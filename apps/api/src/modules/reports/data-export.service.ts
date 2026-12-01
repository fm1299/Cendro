import { Injectable } from '@nestjs/common';

import { CategoriesService } from '../categories';
import { ExpensesService } from '../expenses';
import { TagsService } from '../tags';
import { toMe, UsersService } from '../users';
import { dataExportChunks } from './domain/data-export';

@Injectable()
export class DataExportService {
  constructor(
    private readonly users: UsersService,
    private readonly categories: CategoriesService,
    private readonly tags: TagsService,
    private readonly expenses: ExpensesService,
  ) {}

  /**
   * Everything the user has stored, as JSON text. It is made from what the modules that own the data give,
   * in the shapes the API already uses. Receipts will join it as signed links (PLAN 3.4).
   */
  async *export(userId: string): AsyncGenerator<string> {
    const [user, categories, tags] = await Promise.all([
      this.users.getSignedIn(userId),
      this.categories.list(userId, { includeArchived: true }),
      this.tags.list(userId),
    ]);
    yield* dataExportChunks({
      exportedAt: new Date().toISOString(),
      user: toMe(user),
      categories,
      tags,
      expenses: this.expenses.pages(userId),
    });
  }
}
