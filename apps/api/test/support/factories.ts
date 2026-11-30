/** Makes users and their data through the API, as a client would. */
import {
  type Category,
  categorySchema,
  type Expense,
  expenseSchema,
  type Tag,
  tagSchema,
} from '@expenses/shared';
import { v7 as uuidv7 } from 'uuid';

import type { TestApi, TestUser } from './api';

/** A registered user, signed in, with PEN as their default currency and the default categories. */
export function createUser(test: TestApi): Promise<TestUser> {
  return test.register();
}

export async function createCategory(user: TestUser, overrides: object = {}): Promise<Category> {
  const response = await user
    .post('/categories', {
      id: uuidv7(),
      name: `category ${uuidv7()}`.slice(-40),
      color: '#123456',
      ...overrides,
    })
    .expect(201);
  return categorySchema.parse(response.body);
}

export async function createTag(user: TestUser, overrides: object = {}): Promise<Tag> {
  const response = await user
    .post('/tags', { id: uuidv7(), name: `tag ${uuidv7()}`.slice(-30), ...overrides })
    .expect(201);
  return tagSchema.parse(response.body);
}

/** The body of a valid create, for tests that send it themselves. */
export function expenseBody(overrides: object = {}) {
  return {
    id: uuidv7(),
    amountMinor: 1000,
    currency: 'PEN',
    occurredOn: '2026-06-15',
    ...overrides,
  };
}

export async function createExpense(user: TestUser, overrides: object = {}): Promise<Expense> {
  const response = await user.post('/expenses', expenseBody(overrides)).expect(201);
  return expenseSchema.parse(response.body);
}
