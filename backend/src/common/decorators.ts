import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { PRISMA } from './prisma.module';

/** Inject the PrismaClient. */
export const InjectPrisma = () => Inject(PRISMA);

/** Marks a route as requiring a workspace membership + optional permissions. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().user,
);

export const CurrentWorkspace = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().workspace,
);

export const Public = () => SetMetadata('is_public', true);
