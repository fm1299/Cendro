import { DOMAIN_EVENTS, type DomainEventPayloads, type UpdateMe } from '@expenses/shared';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { AppError } from '../../common/errors/app-error';
import type { UserAccount } from './domain/user-account';
import { type AccountChanges, type NewUser, UsersRepository } from './users.repository';

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly events: EventEmitter2,
  ) {}

  async create(values: NewUser): Promise<UserAccount> {
    const user = await this.users.create(values);
    if (user === 'email_taken') {
      throw new AppError('EMAIL_TAKEN');
    }
    // Awaited, so that a new account is complete when registration answers.
    const registered: DomainEventPayloads['user.registered'] = { userId: user.id };
    await this.events.emitAsync(DOMAIN_EVENTS.userRegistered, registered);
    return user;
  }

  findById(userId: string): Promise<UserAccount | null> {
    return this.users.findById(userId);
  }

  findByEmail(email: string): Promise<UserAccount | null> {
    return this.users.findByEmail(email);
  }

  /**
   * Changes the settings the account's owner can. Turning AI on needs the user's consent, given in this
   * request or an earlier one (FR-GR-6). Amounts already converted keep the currency they were converted to
   * (ADR-0007), and only what is entered from now on uses the new default.
   */
  async update(userId: string, { aiConsent, ...settings }: UpdateMe): Promise<UserAccount> {
    const user = await this.getSignedIn(userId);
    if (settings.aiEnabled === true && user.aiConsentAt === null && aiConsent !== true) {
      throw new AppError('AI_DISABLED', { detail: 'AI features need your consent first.' });
    }
    const changes: AccountChanges = {
      ...settings,
      ...(aiConsent === true && user.aiConsentAt === null && { aiConsentAt: new Date() }),
    };
    const updated = await this.users.update(userId, changes);
    if (!updated) {
      throw new AppError('UNAUTHENTICATED');
    }
    return updated;
  }

  /** Gives the account a new password, from its hash. The caller has checked that the user may. */
  async setPasswordHash(userId: string, hash: string): Promise<void> {
    if (!(await this.users.setPasswordHash(userId, hash))) {
      throw new AppError('NOT_FOUND');
    }
  }

  /** Deletes the account and everything it owns. The caller has checked who is asking. */
  async delete(userId: string): Promise<void> {
    if (!(await this.users.delete(userId))) {
      return;
    }
    const deleted: DomainEventPayloads['user.deleted'] = { userId };
    await this.events.emitAsync(DOMAIN_EVENTS.userDeleted, deleted);
  }

  /** The signed-in user's account. An access token can outlive it by a few minutes. */
  async getSignedIn(userId: string): Promise<UserAccount> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new AppError('UNAUTHENTICATED');
    }
    return user;
  }
}
