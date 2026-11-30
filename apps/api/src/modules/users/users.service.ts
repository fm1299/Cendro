import { Injectable } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error';
import type { UserAccount } from './domain/user-account';
import { type NewUser, UsersRepository } from './users.repository';

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  async create(values: NewUser): Promise<UserAccount> {
    const user = await this.users.create(values);
    if (user === 'email_taken') {
      throw new AppError('EMAIL_TAKEN');
    }
    return user;
  }

  findById(userId: string): Promise<UserAccount | null> {
    return this.users.findById(userId);
  }

  findByEmail(email: string): Promise<UserAccount | null> {
    return this.users.findByEmail(email);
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
