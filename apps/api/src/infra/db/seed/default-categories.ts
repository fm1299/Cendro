import type { Database } from '../client';
import { defaultCategories } from '../schema';

/** The categories a new account starts with (FR-CAT-1). Icons are Lucide names. */
export const DEFAULT_CATEGORIES = [
  { key: 'groceries', name: 'Groceries', color: '#16A34A', icon: 'shopping-basket' },
  { key: 'dining', name: 'Dining out', color: '#EA580C', icon: 'utensils' },
  { key: 'transport', name: 'Transport', color: '#2563EB', icon: 'car' },
  { key: 'housing', name: 'Housing', color: '#7C3AED', icon: 'house' },
  { key: 'utilities', name: 'Utilities', color: '#CA8A04', icon: 'plug' },
  { key: 'health', name: 'Health', color: '#DC2626', icon: 'heart-pulse' },
  { key: 'entertainment', name: 'Entertainment', color: '#DB2777', icon: 'clapperboard' },
  { key: 'shopping', name: 'Shopping', color: '#0891B2', icon: 'shopping-bag' },
  { key: 'subscriptions', name: 'Subscriptions', color: '#4F46E5', icon: 'repeat' },
  { key: 'travel', name: 'Travel', color: '#0D9488', icon: 'plane' },
  { key: 'education', name: 'Education', color: '#9333EA', icon: 'graduation-cap' },
  { key: 'other', name: 'Other', color: '#64748B', icon: 'ellipsis' },
] as const;

/**
 * Adds the templates that are missing. Existing ones are left alone, so running it again doesn't undo an
 * administrator's changes.
 */
export async function seedDefaultCategories(db: Database): Promise<void> {
  await db
    .insert(defaultCategories)
    .values(DEFAULT_CATEGORIES.map((category, index) => ({ ...category, sortOrder: index })))
    .onConflictDoNothing();
}
