# Personal Finance OS

Private-first personal finance app (Phase 1 MVP): accounts, transactions, budgets, savings, wishlist affordability, India transfers, subscriptions, and an AI assistant that recommends but never moves money.

## Stack

- `apps/api` — Fastify + Prisma + PostgreSQL
- `apps/web` — Vite + React
- `apps/mobile` — Expo
- `packages/shared` — money math and financial engines
- `packages/api-client` — typed REST client

## Local setup

```bash
cp .env.example .env
cp .env.example apps/api/.env
pnpm install
pnpm db:up
pnpm --filter @finance-os/shared build
pnpm --filter @finance-os/api prisma:generate
pnpm --filter @finance-os/api exec prisma migrate dev --name init
pnpm db:seed
pnpm test
pnpm dev:api
pnpm dev:web
```

Demo login: `demo@finance.local` / `Demo1234!`

Web: http://localhost:5173  
API: http://localhost:7000  
Mobile widgets: `pnpm dev:mobile` then open the **Widgets** tab. iOS home-screen widgets: see [apps/mobile/IOS_WIDGETS.md](apps/mobile/IOS_WIDGETS.md).

PostgreSQL listens on host port **5433** (to avoid clashing with other local databases) and stores data in a Docker volume, not in the image.
