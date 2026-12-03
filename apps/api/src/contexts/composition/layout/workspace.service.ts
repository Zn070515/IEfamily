import { ConflictException, Injectable } from '@nestjs/common';
import { pool } from '../../../platform/db';
import { SessionAccount } from '../../../platform/session-account';
import { writeAudit } from '../../../platform/audit';
import {
  activeDepartmentScope,
  readContext,
  requireDepartmentMember,
} from '../../membership/access';

const DEFAULT_MODULES = [
  { code: 'work', visible: true },
  { code: 'members', visible: true },
];

export type LayoutInput = {
  version: number;
  modules: { code: string; visible?: boolean }[];
};

@Injectable()
export class WorkspaceService {
  async modules() {
    const r = await pool.query(
      `SELECT code, name, description, implemented FROM modules
        ORDER BY sort_hint, code`,
    );
    return r.rows.map((x) => ({
      code: x.code,
      name: x.name,
      description: x.description,
      implemented: x.implemented,
    }));
  }

  async getLayout(actor: SessionAccount, departmentCode: string) {
    const { active } = await readContext(actor);
    const scope = await activeDepartmentScope(actor.id);
    const registry = await this.modules();
    const byCode = new Map(registry.map((m) => [m.code, m]));

    const r = await pool.query(
      'SELECT modules, version FROM department_layouts WHERE department_code = $1',
      [departmentCode],
    );
    const row = r.rows[0];
    const stored = row ? row.modules : DEFAULT_MODULES;

    const modules = stored
      .filter((x: any) => byCode.has(x.code))
      .map((x: any) => ({ ...byCode.get(x.code), visible: x.visible !== false }));

    return {
      departmentCode,
      modules,
      version: row ? row.version : 0,
      source: row ? 'saved' : 'default',
      editable: Boolean(
        active && (scope.departmentCode === departmentCode || scope.presidium),
      ),
    };
  }

  async saveLayout(actor: SessionAccount, departmentCode: string, input: LayoutInput) {
    await requireDepartmentMember(actor, departmentCode, { allowPresidium: true });

    const registry = await this.modules();
    const known = new Set(registry.map((m) => m.code));
    const seen = new Set<string>();
    for (const m of input.modules) {
      if (!known.has(m.code)) throw new ConflictException(`unknown module: ${m.code}`);
      if (seen.has(m.code)) throw new ConflictException(`duplicate module: ${m.code}`);
      seen.add(m.code);
    }

    const existing = await pool.query(
      'SELECT version FROM department_layouts WHERE department_code = $1',
      [departmentCode],
    );
    const current = existing.rows[0]?.version ?? 0;
    if (input.version !== current) {
      throw new ConflictException('layout version mismatch');
    }

    const modules = input.modules.map((m) => ({ code: m.code, visible: m.visible !== false }));

    if (existing.rowCount) {
      const upd = await pool.query(
        `UPDATE department_layouts
            SET modules = $2, version = version + 1, updated_by = $3, updated_at = now()
          WHERE department_code = $1 AND version = $4
          RETURNING version`,
        [departmentCode, JSON.stringify(modules), actor.id, input.version],
      );
      if (!upd.rowCount) throw new ConflictException('layout changed concurrently');
    } else {
      try {
        await pool.query(
          `INSERT INTO department_layouts (department_code, modules, version, updated_by)
           VALUES ($1, $2, 1, $3)`,
          [departmentCode, JSON.stringify(modules), actor.id],
        );
      } catch (e: any) {
        if (e?.code === '23505') throw new ConflictException('layout changed concurrently');
        throw e;
      }
    }

    await writeAudit(actor.id, 'WORKSPACE_LAYOUT_SAVED', 'department_layout', departmentCode, {
      modules: modules.map((m) => m.code),
    });
    return this.getLayout(actor, departmentCode);
  }
}
