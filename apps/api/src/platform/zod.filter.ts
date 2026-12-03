import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
} from '@nestjs/common';
import { ZodError } from 'zod';

@Catch(ZodError)
export class ZodExceptionFilter implements ExceptionFilter {
  catch(exception: ZodError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse();
    const bad = new BadRequestException(
      exception.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    );
    response.status(bad.getStatus()).json(bad.getResponse());
  }
}
