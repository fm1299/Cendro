import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';

import { ProblemDetailsFilter } from './common/errors/problem-details.filter';
import { LoggerModule } from './common/logging/logger.module';
import { parseJsonBody, requireJsonContentType } from './common/validation/json-body.middleware';
import { ZodValidationPipe } from './common/validation/zod-validation.pipe';
import { ConfigModule } from './config/config.module';
import { DbModule } from './infra/db/db.module';
import { HealthModule } from './modules/health/health.module';

@Module({
  imports: [ConfigModule, LoggerModule, DbModule, HealthModule],
  providers: [
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
    { provide: APP_PIPE, useClass: ZodValidationPipe },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Parsed here, after the logger's middleware, so rejected bodies still appear in the request log.
    consumer.apply(requireJsonContentType, parseJsonBody).forRoutes('{*path}');
  }
}
