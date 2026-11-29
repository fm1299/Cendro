import { type ArgumentMetadata, Injectable, type PipeTransform } from '@nestjs/common';
import { createZodValidationPipe } from 'nestjs-zod';
import { isZodDto } from 'nestjs-zod/dto';

// The filter reports a thrown ZodError as VALIDATION_FAILED with its field paths.
const DtoPipe = createZodValidationPipe({ createValidationException: (error) => error as Error });

/**
 * Validates input against the shared schema named by the parameter's DTO type
 * (`createZodDto(schema)`). A body or query without one is a programming error, so it fails instead of
 * letting unchecked input through.
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  private readonly pipe = new DtoPipe();

  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    const needsSchema = metadata.type === 'body' || metadata.type === 'query';
    if (needsSchema && !isZodDto(metadata.metatype)) {
      throw new Error(`The ${metadata.type} parameter has no schema. Type it with createZodDto().`);
    }
    return this.pipe.transform(value, metadata);
  }
}
