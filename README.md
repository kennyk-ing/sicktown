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
| `pnpm check` | Lint and format checks |
| `pnpm check --write` | Apply automatic fixes |
| `pnpm typecheck` | Type checking |
| `pnpm db:generate` | Generate migrations |
| `pnpm db:migrate` | Apply migrations |
| `pnpm db:studio` | Database browser |
| `pnpm db:stop` | Stop PostgreSQL |

Bundle analysis reports are available under
`node_modules/.rolldown/report/`.

## Testing

```sh
pnpm test
pnpm test:integration
pnpm test:e2e
```

Integration and end-to-end tests require PostgreSQL and use
a dedicated test database. Stop the development server
before running end-to-end tests.

Playwright browsers are provided by the Nix environment.

Run all checks, tests, and the production build with:

```sh
pnpm verify
```
