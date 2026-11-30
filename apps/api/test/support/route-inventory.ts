/** What the API serves, so that the security suite can notice a route it doesn't cover. */
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { z } from 'zod';

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

export type Route = {
  /** Such as `GET /v1/expenses/{id}`. */
  name: string;
  method: (typeof METHODS)[number];
  /** With `{…}` for each path parameter. */
  path: string;
  hasPathId: boolean;
};

const documentSchema = z.object({ paths: z.record(z.string(), z.record(z.string(), z.unknown())) });

function route(method: Route['method'], path: string): Route {
  return { name: `${method.toUpperCase()} ${path}`, method, path, hasPathId: path.includes('{') };
}

const byName = (a: Route, b: Route) => a.name.localeCompare(b.name);

/** Every route in the OpenAPI document. */
export async function documentedRoutes(app: NestExpressApplication): Promise<Route[]> {
  const response = await request(app.getHttpServer()).get('/v1/openapi.json').expect(200);
  const { paths } = documentSchema.parse(response.body);
  return Object.entries(paths)
    .flatMap(([path, operations]) =>
      METHODS.filter((method) => method in operations).map((method) => route(method, path)),
    )
    .sort(byName);
}

/** The part of Express's route table this reads. */
const stackSchema = z.array(
  z.looseObject({
    route: z.looseObject({ path: z.string(), methods: z.record(z.string(), z.boolean()) }).optional(),
  }),
);

/**
 * Every route Express actually has, which includes any a controller left out of the document. The
 * documentation's own pages and the body-parsing middleware aren't routes of the API.
 */
export function registeredRoutes(app: NestExpressApplication): Route[] {
  const { router } = app.getHttpAdapter().getInstance() as { router: { stack: unknown } };
  return stackSchema
    .parse(router.stack)
    .flatMap((layer) => {
      const { path, methods } = layer.route ?? { path: '', methods: {} };
      if (!path.startsWith('/v1/') || /^\/v1\/(docs|openapi)/.test(path) || path.includes('*')) {
        return [];
      }
      const documented = path.replaceAll(/:(\w+)/g, '{$1}');
      return METHODS.filter((method) => methods[method]).map((method) => route(method, documented));
    })
    .sort(byName);
}
