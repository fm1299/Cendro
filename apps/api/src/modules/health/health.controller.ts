import { type Health, healthSchema } from '@expenses/shared';
import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';

import { Public } from '../../common/context/public.decorator';
import { NoRateLimit } from '../../common/throttling/rate-limit.decorator';
import { HealthService } from './health.service';

class HealthDto extends createZodDto(healthSchema) {}

@ApiTags('health')
@Public()
// Limits are counted in Redis, and a health check must answer for itself when Redis is down.
@NoRateLimit()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Liveness. It touches no dependency, so an outage elsewhere doesn't restart the process. */
  @Get()
  @ApiOkResponse({ type: HealthDto })
  check(): Health {
    return { status: 'ok' };
  }

  /** Readiness: the database and Redis answer. Until they do, this process shouldn't get traffic. */
  @Get('ready')
  @ApiOkResponse({ type: HealthDto })
  async ready(): Promise<Health> {
    await this.health.assertReady();
    return { status: 'ok' };
  }
}
