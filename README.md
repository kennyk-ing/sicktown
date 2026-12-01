# Sicktown

Sicktown Poker - Private Poker League Manager

A web application for managing the Sicktown poker league, including tournament registration, results, season standings, player statistics, scoring, payouts, and postseason qualification.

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
- **Testing:** Vitest, Playwright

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
pnpm dev
```

The application is available at http://localhost:3000.

The Nix flake provides Node.js, pnpm, and PostgreSQL. Toolchain versions are pinned through `flake.lock`, and application dependencies are pinned through `pnpm-lock.yaml`.

Alternatively, enter the development environment manually with `nix develop`.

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

```sh
git pull --ff-only
pnpm install --frozen-lockfile
```

## Project Status

Early development. The Nix development environment and TanStack Start application foundation are established.

The initial focus is league administration, tournament management, historical data, and automated scoring and statistics. Additional technologies listed above will be integrated as needed.

All monetary transactions are handled offline.
