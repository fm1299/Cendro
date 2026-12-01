## What and why

<!-- The change, and the milestone in docs/PLAN.md it belongs to. -->

## How it was verified

<!-- What you ran or tried, beyond CI. -->

## Checklist

- [ ] `pnpm lint && pnpm typecheck && pnpm deps:check && pnpm test` pass, and `pnpm test:int` if the API changed
- [ ] Requests and responses use the schemas in `@expenses/shared`
- [ ] Every new query filters by `userId`, and every new route is listed in the cross-user suite
- [ ] Schema changes are new migrations, and applied ones are untouched
- [ ] No secrets, and no personal data or request contents in logs
- [ ] The milestone's boxes in docs/PLAN.md and any affected docs are up to date
