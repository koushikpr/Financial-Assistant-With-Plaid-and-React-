# Personal Finance OS

A private personal finance app: bank sync through Plaid, transactions, budgets, subscriptions, tax estimates, transfers to India, and an AI assistant that answers questions from your own data and proposes changes for you to approve.

- `apps/api`: Fastify, Prisma and PostgreSQL
- `apps/web`: Vite and React
- `packages/shared`: money maths and finance engines
- `packages/api-client`: typed API client

## Requirements

- [Node.js](https://nodejs.org) 20 or newer
- [pnpm](https://pnpm.io): `npm install -g pnpm`
- [Docker](https://www.docker.com/products/docker-desktop/), for the database. You can skip Docker if you use your own PostgreSQL (see [Using your own database](#using-your-own-database)).

## Setup

### 1. Install

```bash
git clone https://github.com/koushikpr/Financial-Assistant-With-Plaid-and-React-.git
cd Financial-Assistant-With-Plaid-and-React-
pnpm install
```

### 2. Create the environment file

```bash
cp .env.example apps/api/.env
```

The defaults work as they are for a local setup. Optional settings:

- **AI assistant:** set `AI_PROVIDER=openrouter` and `OPENROUTER_API_KEY` (from [openrouter.ai](https://openrouter.ai)). With `AI_PROVIDER=mock`, the app runs without AI.
- **Bank sync:** set `PLAID_CLIENT_ID` and `PLAID_SECRET` (from [dashboard.plaid.com](https://dashboard.plaid.com)).
- **Anything you deploy:** replace every `change-me-...` secret with a random value of 32 or more characters.

### 3. Start the database with Docker

```bash
pnpm db:up
```

This starts PostgreSQL 16 on port **5433**. The data is kept in a Docker volume, so it survives restarts.

### 4. Set up the database

```bash
pnpm db:generate
pnpm db:deploy
pnpm db:seed
```

- `db:generate` builds the Prisma client.
- `db:deploy` creates the tables.
- `db:seed` adds a demo account. This step is optional.

### 5. Run the app

```bash
pnpm build
pnpm run dev
```

`pnpm build` is needed once, because the app uses the compiled shared packages. Run it again after changing anything in `packages/`.

- Web app: http://localhost:5173
- API: http://localhost:7000
- Demo login (if you ran the seed): `demo@finance.local` / `Demo1234!`

## Using your own database

Skip step 3 and point the app at your PostgreSQL instead.

1. Create an empty database, for example `finance_os`.
2. Set the connection string in `apps/api/.env`:

   ```
   DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/finance_os
   ```

3. Continue from step 4. `pnpm db:deploy` creates all the tables.

## Troubleshooting

**`pnpm db:deploy` fails with "column ... already exists" (Prisma error P3009 or P3018)**

This happens when some tables or columns were added to the database by hand, so Prisma's migration history is out of date.

1. Clear the failed attempt, using the migration name from the error:

   ```bash
   cd apps/api
   npx prisma migrate resolve --rolled-back <migration_name>
   ```

2. Mark every migration whose changes are already in the database as applied. Each folder name in `apps/api/prisma/migrations` is a migration name.

   ```bash
   npx prisma migrate resolve --applied <migration_name>
   ```

3. Run `pnpm db:deploy` again. It applies only the migrations that are still missing.

These commands only update Prisma's history table. They do not change your data.

## Useful commands

| Command | What it does |
|---|---|
| `pnpm run dev` | Run the API and web app with live reload |
| `pnpm test` | Run all tests |
| `pnpm db:deploy` | Apply new database migrations |
| `pnpm db:migrate` | Create a new migration after editing `schema.prisma` (development only) |
| `pnpm db:studio` | Browse the database in Prisma Studio |
| `docker compose down` | Stop the database (add `-v` to delete its data) |
