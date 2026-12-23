import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectPrisma } from '../../common/decorators';
import type { Prisma } from '../../common/prisma.module';

@Injectable()
export class CategoriesService {
  constructor(@InjectPrisma() private readonly prisma: Prisma) {}

  list(workspaceId: string, type?: 'EXPENSE' | 'INCOME') {
    return this.prisma.category.findMany({
      where: { workspaceId, deletedAt: null, ...(type ? { type } : {}) },
      orderBy: [{ type: 'asc' }, { name: 'asc' }],
    });
  }

  async create(
    workspaceId: string,
    dto: { name: string; type: 'EXPENSE' | 'INCOME'; icon?: string; color?: string; parentId?: string },
  ) {
    try {
      return await this.prisma.category.create({ data: { workspaceId, ...dto } });
    } catch (e: unknown) {
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException('Category name already exists for this type');
      }
      throw e;
    }
  }

  /** Soft-deactivate. Categories referenced by transactions are never hard-deleted. */
  async deactivate(workspaceId: string, id: string) {
    const cat = await this.prisma.category.findFirst({ where: { id, workspaceId, deletedAt: null } });
    if (!cat) throw new NotFoundException('Category not found');
    return this.prisma.category.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  }
}
