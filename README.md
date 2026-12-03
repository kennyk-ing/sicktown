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

Edit `.env` with the database password. URL-encode any reserved characters in the password.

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

The application is available at http://localhost:3000.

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

Review generated SQL before applying migrations. Commit schema changes and all generated migration files together.

### Code Quality

```sh
# Check formatting, linting, and import organization
pnpm check

# Apply formatting and safe automatic fixes
pnpm check --write

# Check TypeScript types
pnpm exec tsc --noEmit

# Build for production
pnpm build
```

Formatting conventions are defined in `biome.json` and `.editorconfig`.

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
