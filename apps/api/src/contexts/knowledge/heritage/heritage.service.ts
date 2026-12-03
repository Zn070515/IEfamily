import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { pool, withTx } from '../../../platform/db';
import type { SessionAccount } from '../../../platform/session-account';
import { ProjectsAccessService } from '../../collaboration/projects/projects-access.service';
import { isActive, latestMembership } from '../../membership/access';

type AssetInput = { title: string; kind: 'link' | 'text'; content: string; note: string };
type VersionInput = { kind: 'link' | 'text'; content: string; note: string };
type RefInput = { assetId: string; version: number };
type HandoverInput = {
  summary: string;
  refs: RefInput[];
  successorDepartmentCode?: string | null;
};

@Injectable()
export class HeritageService {
  constructor(private readonly access: ProjectsAccessService) {}

  private async assetProject(assetId: string) {
    const r = await pool.query('SELECT id, project_id FROM assets WHERE id = $1', [assetId]);
    if (r.rowCount === 0) throw new NotFoundException('asset not found');
    return r.rows[0];
  }

  private async versionsOf(assetId: string) {
    const r = await pool.query(
      `SELECT version, kind, content, note, created_by, created_at
         FROM asset_versions WHERE asset_id = $1 ORDER BY version DESC`,
      [assetId],
    );
    return r.rows;
  }

  async createAsset(actor: SessionAccount, projectId: string, input: AssetInput) {
    await this.access.requireWrite(actor, projectId);
    const id = await withTx(async (c) => {
      await this.access.lockActiveProject(c, projectId, actor.id);
      const a = await c.query(
        `INSERT INTO assets (project_id, title, created_by)
         VALUES ($1, $2, $3) RETURNING id`,
        [projectId, input.title.trim(), actor.id],
      );
      await c.query(
        `INSERT INTO asset_versions (asset_id, version, kind, content, note, created_by)
         VALUES ($1, 1, $2, $3, $4, $5)`,
        [a.rows[0].id, input.kind, input.content.trim(), input.note.trim(), actor.id],
      );
      return a.rows[0].id as string;
    });
    return this.getAsset(actor, id);
  }

  async listAssets(actor: SessionAccount, projectId: string) {
    await this.access.requireRead(actor, projectId);
    const assets = await pool.query(
      `SELECT id, title, created_by, created_at FROM assets
        WHERE project_id = $1 ORDER BY created_at`,
      [projectId],
    );
    const out = [];
    for (const a of assets.rows) {
      out.push({
        id: a.id,
        title: a.title,
        createdBy: a.created_by,
        createdAt: a.created_at,
        versions: await this.versionsOf(a.id),
      });
    }
    return out;
  }

  async getAsset(actor: SessionAccount, assetId: string) {
    const asset = await this.assetProject(assetId);
    await this.access.requireRead(actor, asset.project_id);
    const r = await pool.query(
      'SELECT id, project_id, title, created_by, created_at FROM assets WHERE id = $1',
      [assetId],
    );
    const a = r.rows[0];
    return {
      id: a.id,
      projectId: a.project_id,
      title: a.title,
      createdBy: a.created_by,
      createdAt: a.created_at,
      versions: await this.versionsOf(assetId),
    };
  }

  async addVersion(actor: SessionAccount, assetId: string, input: VersionInput) {
    const asset = await this.assetProject(assetId);
    await this.access.requireWrite(actor, asset.project_id);

    await withTx(async (c) => {
      await c.query('SELECT id FROM assets WHERE id = $1 FOR UPDATE', [assetId]);
      await this.access.lockActiveProject(c, asset.project_id, actor.id);
      const next = await c.query(
        'SELECT COALESCE(max(version), 0) + 1 AS v FROM asset_versions WHERE asset_id = $1',
        [assetId],
      );
      await c.query(
        `INSERT INTO asset_versions (asset_id, version, kind, content, note, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [assetId, next.rows[0].v, input.kind, input.content.trim(), input.note.trim(), actor.id],
      );
    });
    return this.getAsset(actor, assetId);
  }

  private async resolveRefs(refs: RefInput[]) {
    const out = [];
    for (const ref of refs) {
      const r = await pool.query(
        `SELECT a.id AS asset_id, a.title, v.version, v.kind, v.content, v.note
           FROM asset_versions v JOIN assets a ON a.id = v.asset_id
          WHERE a.id = $1 AND v.version = $2`,
        [ref.assetId, ref.version],
      );
      if ((r.rowCount ?? 0) > 0) {
        const x = r.rows[0];
        out.push({
          assetId: x.asset_id,
          title: x.title,
          version: x.version,
          kind: x.kind,
          content: x.content,
          note: x.note,
        });
      }
    }
    return out;
  }

  async createHandover(
    actor: SessionAccount,
    projectId: string,
    input: HandoverInput,
  ) {
    // Handover is the post-completion step, so project status is not required.
    const { project } = await this.access.requireActiveParticipant(actor, projectId);

    const successor = input.successorDepartmentCode || null;
    if (successor) {
      const dept = await pool.query('SELECT 1 FROM departments WHERE code = $1', [successor]);
      if (dept.rowCount === 0) throw new NotFoundException('successor department not found');
    }

    for (const ref of input.refs) {
      const r = await pool.query(
        `SELECT 1 FROM asset_versions v JOIN assets a ON a.id = v.asset_id
          WHERE a.id = $1 AND a.project_id = $2 AND v.version = $3`,
        [ref.assetId, projectId, ref.version],
      );
      if ((r.rowCount ?? 0) === 0) {
        throw new ConflictException('reference must point to an existing version of this project');
      }
    }

    const r = await pool.query(
      `INSERT INTO handover_packages
         (project_id, project_title, summary, refs, successor_department_code, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [
        projectId,
        project.title,
        input.summary.trim(),
        JSON.stringify(input.refs),
        successor,
        actor.id,
      ],
    );
    return this.getHandover(actor, r.rows[0].id);
  }

  private async handoverDetail(handover: any) {
    const refs = await this.resolveRefs(handover.refs || []);
    return {
      id: handover.id,
      projectId: handover.project_id,
      projectTitle: handover.project_title,
      successorDepartmentCode: handover.successor_department_code || null,
      successorDepartmentName: await this.successorName(handover.successor_department_code),
      summary: handover.summary,
      refs,
      createdBy: handover.created_by,
      createdAt: handover.created_at,
    };
  }

  private async successorName(code: string | null): Promise<string | null> {
    if (!code) return null;
    const r = await pool.query('SELECT name FROM departments WHERE code = $1', [code]);
    return r.rows[0]?.name || null;
  }

  private async requireHandoverRead(actor: SessionAccount, projectId: string, successor: string | null) {
    if (successor) {
      const membership = await latestMembership(actor.id);
      if (isActive(membership) && membership?.department_code === successor) return;
    }
    await this.access.requireRead(actor, projectId);
  }

  async listHandovers(actor: SessionAccount, projectId: string) {
    await this.access.requireRead(actor, projectId);
    const r = await pool.query(
      'SELECT * FROM handover_packages WHERE project_id = $1 ORDER BY created_at DESC',
      [projectId],
    );
    const out = [];
    for (const row of r.rows) out.push(await this.handoverDetail(row));
    return out;
  }

  async listVisibleHandovers(actor: SessionAccount) {
    // Project ownership stays in Collaboration; Knowledge only reads its own table.
    const ids = await this.access.readableProjectIds(actor);
    const membership = await latestMembership(actor.id);
    const dept = isActive(membership) ? membership?.department_code || null : null;
    if (ids.length === 0 && !dept) return [];

    const r = await pool.query(
      `SELECT * FROM handover_packages
        WHERE project_id = ANY($1::uuid[])
           OR ($2::text IS NOT NULL AND successor_department_code = $2)
        ORDER BY created_at DESC
        LIMIT 50`,
      [ids, dept],
    );
    const out = [];
    for (const row of r.rows) out.push(await this.handoverDetail(row));
    return out;
  }

  async getHandover(actor: SessionAccount, id: string) {
    const r = await pool.query('SELECT * FROM handover_packages WHERE id = $1', [id]);
    if (r.rowCount === 0) throw new NotFoundException('handover not found');
    await this.requireHandoverRead(
      actor,
      r.rows[0].project_id,
      r.rows[0].successor_department_code,
    );
    return this.handoverDetail(r.rows[0]);
  }
}
