import { Controller, Get } from '@nestjs/common';
import { pool } from '../db';
import { Public } from '../auth/public.decorator';

@Controller('departments')
export class DepartmentsController {
  @Public()
  @Get()
  async list() {
    const r = await pool.query(
      `SELECT code, name, board, kind FROM departments
        ORDER BY board, kind DESC, code`,
    );
    return r.rows;
  }
}
