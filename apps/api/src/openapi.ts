import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';

/** Swagger UI at `/v1/docs` and the document at `/v1/openapi.json`. Call it before the app is initialized. */
export function setupOpenApi(app: INestApplication): void {
  const config = new DocumentBuilder().setTitle('Expenses API').setVersion('1').addBearerAuth().build();

  SwaggerModule.setup('v1/docs', app, () => cleanupOpenApiDoc(SwaggerModule.createDocument(app, config)), {
    jsonDocumentUrl: 'v1/openapi.json',
  });
}
