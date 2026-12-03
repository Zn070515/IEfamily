import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { pool, withTx } from '../../../platform/db';
import { config } from '../../../platform/config';
import { writeAudit } from '../../../platform/audit';
import { escapeLike } from '../../../platform/sql';
import type { SessionAccount } from '../../../platform/session-account';
import { ProjectsAccessService } from '../../collaboration/projects/projects-access.service';
import { isActive, latestMembership } from '../../membership/access';
import {
  allowedMime,
  decodeFileName,
  existsOnDisk,
  removeUpload,
  sanitizeFileName,
  scanBuffer,
  storeUpload,
  verifyContent,
  type UploadFile,
} from './file-storage';
import { allowWithin } from '../../../platform/rate-limit';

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
      `SELECT v.version, v.kind, v.content, v.note, v.created_by, v.created_at,
              f.id AS file_id, f.original_name, f.mime, f.bytes
         FROM asset_versions v
         LEFT JOIN asset_files f ON f.asset_id = v.asset_id AND f.version = v.version
        WHERE v.asset_id = $1
        ORDER BY v.version DESC`,
      [assetId],
    );
    return r.rows.map((x) => ({
      version: x.version,
      kind: x.kind,
      content: x.content,
      note: x.note,
      createdBy: x.created_by,
      createdAt: x.created_at,
      fileId: x.file_id || null,
      fileName: x.original_name || null,
      mime: x.mime || null,
      bytes: x.bytes || null,
    }));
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

  async listAssets(
    actor: SessionAccount,
    projectId: string,
    page: { limit: number; offset: number } = { limit: 200, offset: 0 },
  ) {
    await this.access.requireRead(actor, projectId);
    const assets = await pool.query(
      `SELECT id, title, created_by, created_at FROM assets
        WHERE project_id = $1 ORDER BY created_at, id LIMIT $2 OFFSET $3`,
      [projectId, page.limit, page.offset],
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

  private async validateUpload(
    file: UploadFile | undefined,
  ): Promise<{ mime: string; name: string }> {
    if (!file) throw new BadRequestException('file is required');
    if (file.size > config.maxUploadBytes) {
      throw new PayloadTooLargeException('file is too large');
    }
    const name = sanitizeFileName(decodeFileName(file.originalname));
    const mime = allowedMime(name);
    if (!mime) throw new BadRequestException('unsupported file type');
    verifyContent(name, file.buffer);
    await scanBuffer(file.buffer);
    return { mime, name };
  }

  /** Enforced under advisory locks so concurrent uploads cannot overshoot. */
  private async assertUploadQuota(
    c: any,
    accountId: string,
    projectId: string,
    bytes: number,
  ) {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `upload:project:${projectId}`,
    ]);
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `upload:account:${accountId}`,
    ]);

    const project = await c.query(
      `SELECT coalesce(sum(f.bytes), 0)::bigint AS total
         FROM asset_files f JOIN assets a ON a.id = f.asset_id
        WHERE a.project_id = $1`,
      [projectId],
    );
    if (
      BigInt(project.rows[0].total) + BigInt(bytes) >
      BigInt(config.projectUploadQuotaBytes)
    ) {
      throw new PayloadTooLargeException('project upload quota exceeded');
    }

    const daily = await c.query(
      `SELECT coalesce(sum(bytes), 0)::bigint AS total, count(*)::int AS n
         FROM asset_files
        WHERE created_by = $1 AND created_at > now() - interval '24 hours'`,
      [accountId],
    );
    if (
      BigInt(daily.rows[0].total) + BigInt(bytes) > BigInt(config.accountDailyUploadBytes) ||
      daily.rows[0].n >= config.accountDailyUploadCount
    ) {
      throw new HttpException('daily upload limit reached', 429);
    }
  }

  /**
   * The filesystem cannot join a database transaction, so compensation must
   * ask the database whether the row exists before deleting. A failed commit,
   * an uncertain commit or a post-commit error must never remove referenced
   * bytes; a true orphan is left for the maintenance prune when the database
   * is unreachable.
   */
  private async removeIfUnreferenced(key: string) {
    try {
      const r = await pool.query('SELECT 1 FROM asset_files WHERE storage_key = $1 LIMIT 1', [
        key,
      ]);
      if (r.rowCount === 0) await removeUpload(key);
    } catch {
      // Keep the file when the DB cannot confirm it is unreferenced.
    }
  }

  private uploadSlots = new Map<string, number>();
  private uploadTotal = 0;

  private async withUploadSlot<T>(accountId: string, fn: () => Promise<T>): Promise<T> {
    const maxPerAccount = Number(process.env.UPLOAD_MAX_CONCURRENT || 3);
    const maxGlobal = Number(process.env.UPLOAD_MAX_CONCURRENT_TOTAL || 8);
    const current = this.uploadSlots.get(accountId) || 0;
    if (current >= maxPerAccount || this.uploadTotal >= maxGlobal) {
      throw new HttpException('too many concurrent uploads', 429);
    }
    this.uploadSlots.set(accountId, current + 1);
    this.uploadTotal += 1;
    try {
      return await fn();
    } finally {
      this.uploadTotal -= 1;
      const left = (this.uploadSlots.get(accountId) || 1) - 1;
      if (left <= 0) this.uploadSlots.delete(accountId);
      else this.uploadSlots.set(accountId, left);
    }
  }

  async createFileAsset(
    actor: SessionAccount,
    projectId: string,
    input: { title: string; note: string },
    file: UploadFile | undefined,
  ) {
    return this.withUploadSlot(actor.id, () =>
      this.createFileAssetInner(actor, projectId, input, file),
    );
  }

  private async createFileAssetInner(
    actor: SessionAccount,
    projectId: string,
    input: { title: string; note: string },
    file: UploadFile | undefined,
  ) {
    await this.access.requireWrite(actor, projectId);
    const { mime, name } = await this.validateUpload(file);
    const upload = file as UploadFile;
    const stored = await storeUpload(upload);
    try {
      const created = await withTx(async (c) => {
        await this.access.lockActiveProject(c, projectId, actor.id);
        await this.assertUploadQuota(c, actor.id, projectId, upload.size);
        const a = await c.query(
          `INSERT INTO assets (project_id, title, created_by)
           VALUES ($1, $2, $3) RETURNING id`,
          [projectId, input.title.trim(), actor.id],
        );
        const id = a.rows[0].id as string;
        await c.query(
          `INSERT INTO asset_versions (asset_id, version, kind, content, note, created_by)
           VALUES ($1, 1, 'file', $2, $3, $4)`,
          [id, name, input.note.trim(), actor.id],
        );
        const f = await c.query(
          `INSERT INTO asset_files
             (asset_id, version, original_name, mime, bytes, storage_key, sha256, created_by)
           VALUES ($1, 1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [id, name, mime, upload.size, stored.key, stored.sha256, actor.id],
        );
        const fileId = f.rows[0].id as string;
        await writeAudit(
          actor.id,
          'FILE_UPLOADED',
          'asset',
          id,
          { fileId, bytes: upload.size, mime },
          c,
        );
        return { assetId: id, fileId };
      });
      return await this.getAsset(actor, created.assetId);
    } catch (e) {
      await this.removeIfUnreferenced(stored.key);
      throw e;
    }
  }

  async addFileVersion(
    actor: SessionAccount,
    assetId: string,
    note: string,
    file: UploadFile | undefined,
  ) {
    return this.withUploadSlot(actor.id, () =>
      this.addFileVersionInner(actor, assetId, note, file),
    );
  }

  private async addFileVersionInner(
    actor: SessionAccount,
    assetId: string,
    note: string,
    file: UploadFile | undefined,
  ) {
    const asset = await this.assetProject(assetId);
    await this.access.requireWrite(actor, asset.project_id);
    const { mime, name } = await this.validateUpload(file);
    const upload = file as UploadFile;
    const stored = await storeUpload(upload);
    try {
      const created = await withTx(async (c) => {
        await c.query('SELECT id FROM assets WHERE id = $1 FOR UPDATE', [assetId]);
        await this.access.lockActiveProject(c, asset.project_id, actor.id);
        await this.assertUploadQuota(c, actor.id, asset.project_id, upload.size);
        const next = await c.query(
          'SELECT COALESCE(max(version), 0) + 1 AS v FROM asset_versions WHERE asset_id = $1',
          [assetId],
        );
        const version = next.rows[0].v as number;
        await c.query(
          `INSERT INTO asset_versions (asset_id, version, kind, content, note, created_by)
           VALUES ($1, $2, 'file', $3, $4, $5)`,
          [assetId, version, name, note.trim(), actor.id],
        );
        const f = await c.query(
          `INSERT INTO asset_files
             (asset_id, version, original_name, mime, bytes, storage_key, sha256, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [
            assetId,
            version,
            name,
            mime,
            upload.size,
            stored.key,
            stored.sha256,
            actor.id,
          ],
        );
        const fileId = f.rows[0].id as string;
        await writeAudit(
          actor.id,
          'FILE_UPLOADED',
          'asset',
          assetId,
          { fileId, version, bytes: upload.size, mime },
          c,
        );
        return { fileId, version };
      });
      return await this.getAsset(actor, assetId);
    } catch (e) {
      await this.removeIfUnreferenced(stored.key);
      throw e;
    }
  }

  /** Authorizes a private download; the controller streams the returned key. */
  async fileForDownload(actor: SessionAccount, fileId: string) {
    if (!allowWithin(`download:${actor.id}`, config.downloadRatePerMinute, 60_000)) {
      throw new HttpException('too many downloads', 429);
    }
    const r = await pool.query(
      `SELECT f.id, f.original_name, f.mime, f.bytes, f.storage_key,
              f.asset_id, f.version, a.project_id
         FROM asset_files f JOIN assets a ON a.id = f.asset_id
        WHERE f.id = $1`,
      [fileId],
    );
    if (r.rowCount === 0) throw new NotFoundException('file not found');
    const row = r.rows[0];
    try {
      await this.access.requireRead(actor, row.project_id);
    } catch (e) {
      if (!(e instanceof ForbiddenException)) throw e;
      // Handover recipients may open the fixed versions named in the package,
      // not the whole source project.
      if (!(await this.successorMayRead(actor, row.asset_id, row.version))) throw e;
    }
    if (!(await existsOnDisk(row.storage_key))) {
      throw new NotFoundException('file content is missing');
    }
    await writeAudit(actor.id, 'FILE_DOWNLOADED', 'asset_file', row.id);
    return {
      id: row.id,
      originalName: row.original_name,
      mime: row.mime,
      bytes: row.bytes,
      storageKey: row.storage_key,
    };
  }

  private async successorMayRead(
    actor: SessionAccount,
    assetId: string,
    version: number,
  ): Promise<boolean> {
    const membership = await latestMembership(actor.id);
    if (!isActive(membership) || !membership?.department_code) return false;
    const r = await pool.query(
      `SELECT 1 FROM handover_packages h
        WHERE h.successor_department_code = $1
          AND EXISTS (
            SELECT 1 FROM jsonb_array_elements(h.refs) ref
             WHERE (ref->>'assetId')::uuid = $2
               AND (ref->>'version')::int = $3
          )
        LIMIT 1`,
      [membership.department_code, assetId, version],
    );
    return (r.rowCount ?? 0) > 0;
  }

  private async resolveRefs(refs: RefInput[]) {
    const out = [];
    for (const ref of refs) {
      const r = await pool.query(
        `SELECT a.id AS asset_id, a.title, v.version, v.kind, v.content, v.note,
                f.id AS file_id, f.original_name
           FROM asset_versions v JOIN assets a ON a.id = v.asset_id
           LEFT JOIN asset_files f ON f.asset_id = v.asset_id AND f.version = v.version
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
          fileId: x.file_id || null,
          fileName: x.original_name || null,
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

  private async refMapsFor(handovers: any[]) {
    const pairs: { assetId: string; version: number }[] = [];
    const seen = new Set<string>();
    for (const handover of handovers) {
      for (const ref of handover.refs || []) {
        const key = `${ref.assetId}:${ref.version}`;
        if (!seen.has(key)) {
          seen.add(key);
          pairs.push(ref);
        }
      }
    }
    if (pairs.length === 0) return new Map<string, any>();
    const r = await pool.query(
      `SELECT a.id AS asset_id, a.title, v.version, v.kind, v.content, v.note,
              f.id AS file_id, f.original_name
         FROM unnest($1::uuid[], $2::int[]) AS x(asset_id, version)
         JOIN assets a ON a.id = x.asset_id
         JOIN asset_versions v ON v.asset_id = x.asset_id AND v.version = x.version
         LEFT JOIN asset_files f ON f.asset_id = v.asset_id AND f.version = v.version`,
      [pairs.map((p) => p.assetId), pairs.map((p) => p.version)],
    );
    const map = new Map<string, any>();
    for (const x of r.rows) {
      map.set(`${x.asset_id}:${x.version}`, {
        assetId: x.asset_id,
        title: x.title,
        version: x.version,
        kind: x.kind,
        content: x.content,
        note: x.note,
        fileId: x.file_id || null,
        fileName: x.original_name || null,
      });
    }
    return map;
  }

  private async handoverDetail(handover: any, refMap?: Map<string, any>) {
    const refs = refMap
      ? (handover.refs || [])
          .map((ref: any) => refMap.get(`${ref.assetId}:${ref.version}`))
          .filter(Boolean)
      : await this.resolveRefs(handover.refs || []);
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

  async listHandovers(
    actor: SessionAccount,
    projectId: string,
    page: { limit: number; offset: number } = { limit: 50, offset: 0 },
  ) {
    await this.access.requireRead(actor, projectId);
    const r = await pool.query(
      `SELECT * FROM handover_packages WHERE project_id = $1
        ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
      [projectId, page.limit, page.offset],
    );
    const refMap = await this.refMapsFor(r.rows);
    const out = [];
    for (const row of r.rows) out.push(await this.handoverDetail(row, refMap));
    return out;
  }

  async listVisibleHandovers(
    actor: SessionAccount,
    page: { limit: number; offset: number } = { limit: 50, offset: 0 },
  ) {
    // Project ownership stays in Collaboration; Knowledge only reads its own table.
    const ids = await this.access.readableProjectIds(actor);
    const membership = await latestMembership(actor.id);
    const dept = isActive(membership) ? membership?.department_code || null : null;
    if (ids.length === 0 && !dept) return [];

    const r = await pool.query(
      `SELECT * FROM handover_packages
        WHERE project_id = ANY($1::uuid[])
           OR ($2::text IS NOT NULL AND successor_department_code = $2)
        ORDER BY created_at DESC, id DESC
        LIMIT $3 OFFSET $4`,
      [ids, dept, page.limit, page.offset],
    );
    const refMap = await this.refMapsFor(r.rows);
    const out = [];
    for (const row of r.rows) out.push(await this.handoverDetail(row, refMap));
    return out;
  }

  /** Read contract for Inbox: recent handovers addressed to the member's department. */
  async incomingHandovers(accountId: string) {
    const membership = await latestMembership(accountId);
    if (!isActive(membership) || !membership?.department_code) return [];
    const r = await pool.query(
      `SELECT id, project_title, summary, created_at
         FROM handover_packages
        WHERE successor_department_code = $1
          AND created_at > now() - interval '30 days'
        ORDER BY created_at DESC
        LIMIT 10`,
      [membership.department_code],
    );
    return r.rows.map((x) => ({
      id: x.id,
      projectTitle: x.project_title,
      summary: x.summary,
      createdAt: x.created_at,
    }));
  }

  /** Read contract for Discovery: handovers the actor may read, filtered by text. */
  async searchVisibleHandovers(actor: SessionAccount, term: string, limit = 10) {
    const ids = await this.access.readableProjectIds(actor);
    const membership = await latestMembership(actor.id);
    const dept = isActive(membership) ? membership?.department_code || null : null;
    if (ids.length === 0 && !dept) return [];
    const r = await pool.query(
      `SELECT id, project_title, summary
         FROM handover_packages
        WHERE (project_id = ANY($1::uuid[])
               OR ($2::text IS NOT NULL AND successor_department_code = $2))
          AND (project_title ILIKE '%' || $3 || '%' OR summary ILIKE '%' || $3 || '%')
        ORDER BY created_at DESC
        LIMIT $4`,
      [ids, dept, escapeLike(term), limit],
    );
    return r.rows.map((x) => ({
      id: x.id,
      projectTitle: x.project_title,
      summary: x.summary,
    }));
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
