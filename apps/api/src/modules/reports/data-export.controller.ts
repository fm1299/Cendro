import { Readable } from 'node:stream';

import { Controller, Get, Header, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { type AuthenticatedUser, CurrentUser } from '../../common/context/current-user.decorator';
import { DataExportService } from './data-export.service';

/** The part of `/me` that reads all of the user's data, which the reports module may do. */
@ApiTags('account')
@ApiBearerAuth()
@Controller('me')
export class DataExportController {
  constructor(private readonly dataExport: DataExportService) {}

  @Get('export')
  @Header('Content-Type', 'application/json; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="expenses-data.json"')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ description: 'Every record the user owns, as JSON', content: { 'application/json': {} } })
  export(@CurrentUser() user: AuthenticatedUser): StreamableFile {
    return new StreamableFile(Readable.from(this.dataExport.export(user.id)));
  }
}
