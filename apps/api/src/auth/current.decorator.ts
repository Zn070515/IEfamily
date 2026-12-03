import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const Current = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest().account;
});
