import { DOMAIN_EVENTS, type DomainEventPayloads } from '@expenses/shared';
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { CategoriesService } from '../categories.service';

@Injectable()
export class CopyDefaultsListener {
  private readonly logger = new Logger(CopyDefaultsListener.name);

  constructor(private readonly categories: CategoriesService) {}

  @OnEvent(DOMAIN_EVENTS.userRegistered)
  async handle({ userId }: DomainEventPayloads['user.registered']): Promise<void> {
    try {
      await this.categories.copyDefaults(userId);
    } catch (error) {
      // The account already exists, so failing its registration would only strand it.
      this.logger.error({ err: error, userId }, 'The default categories were not copied');
    }
  }
}
