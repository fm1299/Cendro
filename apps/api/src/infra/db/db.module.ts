import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Pool } from 'pg';

import { ConfigModule, ENV } from '../../config/config.module';
import type { Env } from '../../config/env.schema';
import { createDatabase, createPool } from './client';

/** Inject the database with `@Inject(DB) db: Database`. */
export const DB = Symbol('DB');

const PG_POOL = Symbol('PG_POOL');

/** Connects on first use, so the API can start, and answer liveness checks, without the database. */
@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: PG_POOL,
      inject: [ENV],
      useFactory: (env: Env) => {
        const pool = createPool(env.DATABASE_URL);
        const logger = new Logger('Database');
        // Raised when the server drops an idle connection. Unhandled, it would end the process.
        pool.on('error', (error) => {
          logger.error({ err: error }, 'Idle database connection failed');
        });
        return pool;
      },
    },
    { provide: DB, inject: [PG_POOL], useFactory: createDatabase },
  ],
  exports: [DB],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
