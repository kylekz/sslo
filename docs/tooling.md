# Tooling

Linting, formatting and type checks are built into Bun and set up like cosmo-web.

| Command             | What it does                                 |
| ------------------- | -------------------------------------------- |
| `bun run lint`      | Lints and type-checks every package          |
| `bun run lint:fix`  | Fixes what can be fixed automatically        |
| `bun run format`    | Formats every package                        |
| `bun run typecheck` | Only checks types                            |
| `bun run test`      | Runs all tests. Needs `docker compose up -d` |

- **Rules** are in `packages/lint`, and every package extends them in its `oxlint.config.ts`. All of them are errors. Our own `anti-slop` rules are explained in its [README](../packages/lint/README.md).
- **Formatting** is configured in `bunfig.toml`. It covers TypeScript, CSS, JSON, YAML and Markdown.
- **Before a commit**, `.githooks/pre-commit` lints and formats the staged files. `bun install` turns it on.
- **To skip a rule on one line**, write `// oxlint-disable-next-line <rule> -- <reason>`. The reason is required, and unused ones fail the lint.
- `.git-blame-ignore-revs` lists commits that only changed formatting.
- Bun only installs packages that are at least a day old, which keeps out most hijacked releases.
