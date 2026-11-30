import { uuidSchema } from '@expenses/shared';
import { Injectable, type PipeTransform } from '@nestjs/common';

import { AppError } from '../errors/app-error';

/** For `:id` in a path. Text that isn't a UUID names no resource, so it is NOT_FOUND like any other. */
@Injectable()
export class ResourceIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const id = uuidSchema.safeParse(value);
    if (!id.success) {
      throw new AppError('NOT_FOUND');
    }
    return id.data;
  }
}
