# Tooling

Linting, formatting and type checks are built into Bun and set up like cosmo-web. Run the scripts in the root folder:

| Command             | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `bun run lint`      | Lints and type-checks every package                                 |
| `bun run lint:fix`  | Fixes what can be fixed automatically                               |
| `bun run format`    | Formats the apps and packages, but not `docs` or the toolkit        |
| `bun run typecheck` | Only checks types                                                   |
| `bun run test`      | Runs all tests. Needs `docker compose up -d postgres floci mailpit` |
| `bun fmt <files>`   | Formats single files, such as the ones in `docs`                    |

- **Rules** are in `packages/lint`, and every package extends them in its `oxlint.config.ts`. All of them are errors. Our own `anti-slop` rules are explained in its [README](../packages/lint/README.md).
- **Formatting** is configured in `bunfig.toml`. It covers TypeScript, CSS, JSON, YAML and Markdown.
- **Before a commit**, `.githooks/pre-commit` lints and formats the staged files. `bun install` turns it on.
- **When Claude edits a TypeScript file**, a hook in `.claude/settings.json` formats and lints it at once. The same file blocks npm and pnpm.
- **To skip a rule on one line**, write `// oxlint-disable-next-line <rule> -- <reason>`. Always give the reason. Unused ones fail the lint.
- `.git-blame-ignore-revs` lists commits that only changed formatting.
- Bun only installs packages that are at least a day old, which keeps out most hijacked releases. Its own types are the exception.
