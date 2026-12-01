import { endOfMonth, type ReportSummary, todayInTimeZone } from '@expenses/shared';
import { Injectable } from '@nestjs/common';

import { UsersService } from '../users';
import { buildSummary } from './domain/summary';
import { ReportsRepository } from './reports.repository';

@Injectable()
export class ReportsService {
  constructor(
    private readonly reports: ReportsRepository,
    private readonly users: UsersService,
  ) {}

  /**
   * A month of spending in the user's default currency. Without a month, it is the current one, which
   * depends on where the user is. An expense converted before the default currency changed stays in the
   * old one until the amounts are recomputed (PLAN 6.5).
   */
  async summary(userId: string, month?: string): Promise<ReportSummary> {
    const user = await this.users.getSignedIn(userId);
    const reported = month ?? todayInTimeZone(user.timeZone).slice(0, 7);
    const first = `${reported}-01`;
    const rows = await this.reports.totalsByCategory(userId, first, endOfMonth(first));
    return buildSummary(reported, user.defaultCurrency, rows);
  }
}
