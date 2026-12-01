import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ThrottlerModule } from '@nestjs/throttler';
import type { Redis } from 'ioredis';

import { ProblemDetailsFilter } from './common/errors/problem-details.filter';
import { LoggerModule } from './common/logging/logger.module';
import { RateLimitGuard } from './common/throttling/rate-limit.guard';
import { redisThrottlerStorage, throttlerOptions } from './common/throttling/throttler.config';
import { parseJsonBody, requireJsonContentType } from './common/validation/json-body.middleware';
import { ZodValidationPipe } from './common/validation/zod-validation.pipe';
import { ConfigModule } from './config/config.module';
import { DbModule } from './infra/db/db.module';
import { MailModule } from './infra/mail/mail.module';
import { REDIS, RedisModule } from './infra/redis/redis.module';
import { AuthModule, JwtAuthGuard, RolesGuard } from './modules/auth';
import { CategoriesModule } from './modules/categories';
import { ExpensesModule } from './modules/expenses';
import { HealthModule } from './modules/health';
import { ReportsModule } from './modules/reports';
import { TagsModule } from './modules/tags';
import { UsersModule } from './modules/users';

@Module({
  imports: [
    ConfigModule,
    LoggerModule,
    DbModule,
    RedisModule,
    MailModule,
    EventEmitterModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [REDIS],
      useFactory: (redis: Redis) => throttlerOptions(redisThrottlerStorage(redis)),
    }),
    AuthModule,
    UsersModule,
    CategoriesModule,
    TagsModule,
    ExpensesModule,
    ReportsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    // Guards run in this order: who is asking, then how often, then whether they may.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Parsed here, after the logger's middleware, so rejected bodies still appear in the request log.
    consumer.apply(requireJsonContentType, parseJsonBody).forRoutes('{*path}');
  }
}
