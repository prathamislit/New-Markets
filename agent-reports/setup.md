# Workspace setup

Added the pnpm workspace, shared TypeScript configuration, and four private packages. The web package declares React, Vite, Vitest, jsdom, and Testing Library. Domain and collectors use Node's native TypeScript test runner. The root test script delegates to each package.

## Verification

- Node.js v22.23.1 is available.
- Parsed all five package manifests and shared TypeScript JSON.
- Checked package names, test entries, and workspace dependencies.
- Parsed the workspace YAML and verified its three globs.
- `pnpm test` exited 127 with `command not found: pnpm`.
- Corepack could not resolve `registry.npmjs.org` (`ENOTFOUND`).

Dependency installation, lockfile generation, web builds, and browser tests remain unverified. No dependencies were installed. No commit, push, or deployment was made.
