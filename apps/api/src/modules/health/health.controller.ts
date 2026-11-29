import { type Health, healthSchema } from '@expenses/shared';
import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';

class HealthDto extends createZodDto(healthSchema) {}

@ApiTags('health')
@Controller('health')
export class HealthController {
  /** Liveness. It touches no dependency, so an outage elsewhere doesn't restart the process. */
  @Get()
  @ApiOkResponse({ type: HealthDto })
  check(): Health {
    return { status: 'ok' };
  }
}
