# Sicktown
Sicktown Poker - Private Poker League Manager

A web application for managing the Sicktown poker league, including tournament registration, results, season standings, player statistics, scoring, payouts, and postseason qualification.

## Technology Stack

- **Language:** TypeScript
- **Runtime:** Node.js 26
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

Clone the repository and enter the project directory:

```sh
git clone <repository-url>
cd sicktown
direnv allow
```

The Nix flake provides the required development tools, including Node.js, pnpm, and PostgreSQL. Toolchain versions are pinned through `flake.lock`.

Alternatively, enter the development environment manually:

```sh
nix develop
```

## Project Status

Early development. The initial focus is league administration, tournament management, historical data, and automated scoring and statistics.

All monetary transactions are handled offline.
