import type { Me, UserRole } from '@expenses/shared';

export type UserAccount = {
  id: string;
  email: string;
  /** Null for accounts that only sign in through another provider. */
  passwordHash: string | null;
  role: UserRole;
  status: 'active' | 'disabled';
  defaultCurrency: string;
  timeZone: string;
  locale: string;
  aiEnabled: boolean;
  aiConsentAt: Date | null;
  budgetThresholds: number[];
  isDemo: boolean;
};

/** What the account's owner sees of it. Fields are listed one by one, so that none leaks by being added. */
export function toMe(user: UserAccount): Me {
  return {
    id: user.id,
    email: user.email,
    defaultCurrency: user.defaultCurrency,
    timeZone: user.timeZone,
    locale: user.locale,
    aiEnabled: user.aiEnabled,
    aiConsentAt: user.aiConsentAt?.toISOString() ?? null,
    budgetThresholds: user.budgetThresholds,
    role: user.role,
    isDemo: user.isDemo,
  };
}
