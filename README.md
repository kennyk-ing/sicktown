# Sicktown Poker

A web application for managing the Sicktown Poker private
tournament poker league, including tournament registration,
results, standings, and player statistics.

Built with TypeScript, TanStack Start, React, shadcn/ui,
PostgreSQL, Drizzle, and Better Auth.

Currently in development.

## Getting Started

The development environment uses Nix and pnpm.

```sh
git clone https://github.com/kennyk-ing/sicktown.git
cd sicktown
nix develop
pnpm install --frozen-lockfile
```

Alternatively, use direnv to activate the development environment.

### Database

Initialize a local PostgreSQL cluster:

```sh
initdb -D .pgdata --encoding=UTF8 --auth-local=peer --auth-host=scram-sha-256
```

Configure `.pgdata/postgresql.conf`:

```ini
listen_addresses = '127.0.0.1'
port = 5432
unix_socket_directories = '/absolute/path/to/sicktown/.pgdata'
```

Start PostgreSQL:

```sh
pnpm db:start
psql -h "$PWD/.pgdata" -d postgres
```

Create the development and test databases:

```sql
CREATE ROLE sicktown WITH LOGIN;
\password sicktown
CREATE DATABASE sicktown OWNER sicktown;

CREATE ROLE sicktown_test WITH LOGIN;
\password sicktown_test
CREATE DATABASE sicktown_test OWNER sicktown_test;

-- Create a separate database for each supported browser test worker.
SELECT format(
  'CREATE DATABASE %I OWNER sicktown_test',
  'sicktown_test_e2e_' || worker
)
FROM generate_series(0, 7) AS worker
\gexec

\q
```

### Configuration

```sh
cp .env.example .env
cp .env.test.example .env.test
```

Update both files with their respective database credentials
and unique authentication secrets. Generate each secret with:

```sh
node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64"))'
```

Apply migrations and start the application:

```sh
pnpm db:migrate
pnpm dev
```

The application is available at http://localhost:18743.

## Development

| Command | Description |
|---|---|
| `pnpm dev` | Start the development server |
| `pnpm build` | Production build |
| `pnpm build:analyze` | Generate a bundle analysis report |
| `pnpm check` | Lint and format checks |
| `pnpm check --write` | Apply automatic fixes |
| `pnpm typecheck` | Type checking |
| `pnpm db:start` | Start PostgreSQL |
| `pnpm db:status` | Check PostgreSQL status |
| `pnpm db:stop` | Stop PostgreSQL |
| `pnpm db:generate` | Generate migrations |
| `pnpm db:migrate` | Apply migrations |
| `pnpm db:studio` | Database browser |

Bundle analysis reports are available under
`node_modules/.rolldown/report/`.

## Testing

| Command | Description |
|---|---|
| `pnpm test` | Unit tests |
| `pnpm test:watch` | Unit tests in watch mode |
| `pnpm test:integration` | Integration tests |
| `pnpm test:e2e` | Browser tests |
| `pnpm test:e2e:quick` | Browser tests with one worker |
| `pnpm test:e2e:ui` | Interactive browser tests |
| `pnpm test:all` | All test suites |
| `pnpm verify` | All checks, tests and production build |

Integration and browser tests require PostgreSQL. Test migrations
are applied automatically. The Nix environment provides the
Playwright browsers.

Integration tests use `sicktown_test`. Browser tests use separate
databases (`sicktown_test_e2e_0` through `sicktown_test_e2e_7`)
and application servers on ports 18744 through 18751.

Test databases are reset between tests.

Browser tests default to six workers locally and one in CI.
Set `SICKTOWN_E2E_WORKERS` to override the worker count (1–8).

```sh
SICKTOWN_E2E_WORKERS=4 pnpm test:e2e
```

Avoid running multiple browser test commands simultaneously
because they share build output and worker resources.
