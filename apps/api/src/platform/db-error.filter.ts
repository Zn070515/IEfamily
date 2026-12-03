import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { DatabaseError } from 'pg';
import type { Response } from 'express';

/**
 * Maps driver-level failures to typed HTTP responses. Without this, a
 * malformed uuid in a path parameter surfaces as a 500 and leaks that the
 * value never reached business logic.
 */
@Catch(DatabaseError)
export class DbExceptionFilter implements ExceptionFilter {
  catch(exception: DatabaseError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception.code === '22P02') {
      res.status(400).json({ statusCode: 400, message: 'invalid identifier' });
      return;
    }
    if (exception.code === '23505') {
      res.status(409).json({ statusCode: 409, message: 'already exists' });
      return;
    }
    res.status(500).json({ statusCode: 500, message: 'database error' });
  }
}
