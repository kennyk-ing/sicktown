# Sicktown

A web application for managing the Sicktown Poker private poker league, including tournament registration, results, season standings, player statistics, scoring, payouts, and postseason qualification.

All monetary transactions are handled offline.

## Technology Stack

- **Language:** TypeScript
- **Runtime:** Node.js 26 LTS
- **Framework:** TanStack Start
- **UI:** React, shadcn/ui, Tailwind CSS
- **Validation:** Zod
- **Database:** PostgreSQL 18
- **ORM:** Drizzle
- **Package Manager:** pnpm
- **Linting and Formatting:** Biome
- **Unit and Integration Testing:** Vitest
- **End-to-End Testing:** Playwright

## Development

### Prerequisites

- Git
- Nix with flakes enabled
- direnv with nix-direnv integration

### Getting Started

```sh
git clone https://github.com/kennyk-ing/sicktown.git
cd sicktown
direnv allow
pnpm install --frozen-lockfile
```

The Nix flake provides Node.js, pnpm, and PostgreSQL. Toolchain versions are pinned through `flake.lock`, and application dependencies are pinned through `pnpm-lock.yaml`.

Alternatively, enter the development environment manually with `nix develop` instead of `direnv allow`.

### Database Setup

Initialize the local PostgreSQL cluster once per development machine:

```sh
initdb -D .pgdata --encoding=UTF8 --auth-local=peer --auth-host=scram-sha-256
```

Configure `.pgdata/postgresql.conf`, replacing the socket directory with the absolute path to your project's `.pgdata` directory:

```ini
listen_addresses = '127.0.0.1'
port = 5432
unix_socket_directories = '/absolute/path/to/sicktown/.pgdata'
```

Start PostgreSQL and connect as the local database administrator:

```sh
pnpm db:start
psql -h "$PWD/.pgdata" -d postgres
```

Create the application role and database:

```sql
CREATE ROLE sicktown WITH LOGIN;
\password sicktown
CREATE DATABASE sicktown OWNER sicktown;
\q
```

Create the local environment configuration:

```sh
cp .env.example .env
```

Edit `.env` with the database password. URL-encode any reserved
characters in the password.

Generate an authentication secret:

```sh
node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64"))'
```

Set `BETTER_AUTH_SECRET` to the generated value and
`BETTER_AUTH_URL` to `http://localhost:18743`.

Apply the existing migrations:

```sh
pnpm db:migrate
```

Local database contents and credentials are excluded from version control.

### Development Workflow

Start PostgreSQL if it is not already running, then start the development server:

```sh
pnpm db:start
pnpm dev
```

The application is available at http://localhost:18743.

Stop PostgreSQL when finished:

```sh
pnpm db:stop
```

### Database Commands

| Command | Description |
|---|---|
| `pnpm db:start` | Start PostgreSQL |
| `pnpm db:stop` | Stop PostgreSQL |
| `pnpm db:status` | Check PostgreSQL status |
| `pnpm db:generate` | Generate migrations from schema changes |
| `pnpm db:migrate` | Apply pending migrations |
| `pnpm db:studio` | Open Drizzle Studio |
| `pnpm db:test:migrate` | Apply pending migrations to the test database |

Review generated SQL before applying migrations. Commit schema changes and all generated migration files together.

### Code Quality

```sh
# Check formatting, linting, and import organization
pnpm check

# Apply formatting and safe automatic fixes
pnpm check --write

# Check TypeScript types
pnpm typecheck

# Build for production
pnpm build

# Run all checks, tests, and production build
pnpm verify
```

Formatting conventions are defined in `biome.json` and `.editorconfig`.

### Testing

#### Test Database Setup

The integration and end-to-end suites use a dedicated PostgreSQL
database and role within the local development cluster.

With PostgreSQL running, create the test role and database once:

```sh
psql -h "$PWD/.pgdata" -d postgres \
  -c 'CREATE ROLE sicktown_test WITH LOGIN;' \
  -c '\password sicktown_test' \
  -c 'CREATE DATABASE sicktown_test OWNER sicktown_test;'
```

Create the test environment configuration:

```sh
cp .env.test.example .env.test
```

Edit `.env.test` with the test database password. URL-encode
reserved characters in the password.

Generate a separate authentication secret for testing:

```sh
node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64"))'
```

Set `BETTER_AUTH_SECRET` to the generated value and
`BETTER_AUTH_URL` to `http://localhost:18744`.

Do not reuse the development authentication secret.

Apply the migrations:

```sh
pnpm db:test:migrate
```

The test suites automatically apply pending migrations and
remove test records between tests. Never store valuable data
in the test database.

#### Running Tests

| Command | Description |
|---|---|
| `pnpm test` | Run unit tests |
| `pnpm test:watch` | Run unit tests in watch mode |
| `pnpm test:integration` | Run PostgreSQL integration tests |
| `pnpm test:e2e` | Run browser tests |
| `pnpm test:e2e:ui` | Open Playwright's interactive test runner |
| `pnpm test:all` | Run all test suites sequentially |
| `pnpm verify` | Run complete project verification |

Unit tests do not require PostgreSQL.

Integration and E2E tests require PostgreSQL to be running.
Stop any interactive Vite development server before running E2E
tests. Playwright manages its own application server.

Do not run database-dependent test suites concurrently.

#### Testing Conventions

- Colocate unit tests using `*.test.ts`.
- Colocate integration tests using `*.integration.test.ts`.
- Place E2E tests in `tests/e2e/`.
- Use real PostgreSQL connections for database integration tests.
- Seed prerequisites directly rather than through unrelated UI workflows.
- Prefer accessible, user-facing locators in browser tests.
- Keep tests independent and deterministic.
- Use supported Better Auth APIs to create test accounts and
  establish authenticated sessions.
- Test authorization at the server-function boundary, not only
  through route guards and UI restrictions.
- Capture and replay application-generated server-function requests
  rather than hardcoding generated RPC identifiers.
- Use concise comments to identify distinct behaviors within
  complex tests.

#### Browser Support

Playwright browser binaries are provided by the Nix development
environment. The installed Playwright package version must match
the version provided by the pinned Nixpkgs revision.

Do not run `playwright install` when using the Nix development shell.

Automated E2E tests currently target Chromium.

Before production launch, the application must support Chromium,
Firefox, and Safari on desktop and mobile. Automated Firefox and
WebKit coverage and real-device iOS testing are required.

### Synchronizing Development Environments

With PostgreSQL running:

```sh
git pull --ff-only
pnpm install --frozen-lockfile
pnpm db:migrate
```

Review `.env.example` for any new environment variables.

## Project Status

In early development. Not ready for use.
