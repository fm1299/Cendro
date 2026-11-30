import { type Health, healthSchema } from '@expenses/shared';
import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';

import { Public } from '../../common/context/public.decorator';
import { NoRateLimit } from '../../common/throttling/rate-limit.decorator';

class HealthDto extends createZodDto(healthSchema) {}

@ApiTags('health')
@Public()
// Limits are counted in Redis, and liveness must not depend on it.
@NoRateLimit()
@Controller('health')
export class HealthController {
  /** Liveness. It touches no dependency, so an outage elsewhere doesn't restart the process. */
  @Get()
  @ApiOkResponse({ type: HealthDto })
  check(): Health {
    return { status: 'ok' };
  }
}
