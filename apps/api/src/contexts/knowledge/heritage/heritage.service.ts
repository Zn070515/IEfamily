import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { pool, withTx } from '../../../platform/db';
import { readContext } from '../../membership/access';
import type { SessionAccount } from '../../../platform/session-account';
import { ProjectsAccessService } from '../../collaboration/projects/projects-access.service';

type AssetInput = { title: string; kind: 'link' | 'text'; content: string; note: string };
type VersionInput = { kind: 'link' | 'text'; content: string; note: string };
type RefInput = { assetId: string; version: number };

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
      const a = await c.query(
        `INSERT INTO assets (project_id, title, created_by)
         SELECT $1, $2, $3 FROM projects WHERE id = $1 AND status = 'active'
         RETURNING id`,
        [projectId, input.title.trim(), actor.id],
      );
      if (a.rowCount === 0) throw new ConflictException('project is not active');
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
      const project = await c.query(
        'SELECT status FROM projects WHERE id = $1 FOR SHARE',
        [asset.project_id],
      );
      if (project.rows[0]?.status !== 'active') {
        throw new ConflictException('project is not active');
      }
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
    input: { summary: string; refs: RefInput[] },
  ) {
    // Handover is the post-completion step, so project status is not required.
    await this.access.requireActiveParticipant(actor, projectId);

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
      `INSERT INTO handover_packages (project_id, summary, refs, created_by)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [projectId, input.summary.trim(), JSON.stringify(input.refs), actor.id],
    );
    return this.getHandover(actor, r.rows[0].id);
  }

  private async handoverDetail(handover: any) {
    const refs = await this.resolveRefs(handover.refs || []);
    return {
      id: handover.id,
      projectId: handover.project_id,
      projectTitle: handover.project_title,
      summary: handover.summary,
      refs,
      createdBy: handover.created_by,
      createdAt: handover.created_at,
    };
  }

  async listHandovers(actor: SessionAccount, projectId: string) {
    await this.access.requireRead(actor, projectId);
    const r = await pool.query(
      `SELECT h.*, p.title AS project_title FROM handover_packages h
         JOIN projects p ON p.id = h.project_id
        WHERE h.project_id = $1 ORDER BY h.created_at DESC`,
      [projectId],
    );
    const out = [];
    for (const row of r.rows) out.push(await this.handoverDetail(row));
    return out;
  }

  async listVisibleHandovers(actor: SessionAccount) {
    const { active } = await readContext(actor);
    const r = await pool.query(
      `SELECT h.*, p.title AS project_title FROM handover_packages h
         JOIN projects p ON p.id = h.project_id
        WHERE p.mode = 'public'
           OR ($2::boolean AND EXISTS (
             SELECT 1 FROM project_participants pp
              WHERE pp.project_id = p.id AND pp.account_id = $1
           ))
        ORDER BY h.created_at DESC
        LIMIT 50`,
      [actor.id, active],
    );
    const out = [];
    for (const row of r.rows) out.push(await this.handoverDetail(row));
    return out;
  }

  async getHandover(actor: SessionAccount, id: string) {
    const r = await pool.query(
      `SELECT h.*, p.title AS project_title FROM handover_packages h
         JOIN projects p ON p.id = h.project_id WHERE h.id = $1`,
      [id],
    );
    if (r.rowCount === 0) throw new NotFoundException('handover not found');
    await this.access.requireRead(actor, r.rows[0].project_id);
    return this.handoverDetail(r.rows[0]);
  }
}
