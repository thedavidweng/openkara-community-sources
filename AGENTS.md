# openkara-community-sources

- Run `mise run gate` before every push (`hk.pkl` enforces this on `pre-push`).
- Keep this single root `AGENTS.md`; never add `CLAUDE.md`, `GEMINI.md`, `.cursorrules`, `.windsurfrules`, or `.clinerules`.
- Standards baseline: `thedavidweng/home` (`docs/standards.md`).
- Local Bun-host prototype for OpenKara source API v1 (`packages/source-netease`, `packages/source-youtube`, `registry.json`, `types/index.d.ts`).
- Checks: `bun run typecheck` (`tsc -p jsconfig.json`), `bun test`, `bun run check`.
- Skills (reference only; install project-level via `npx skills add <pkg> -a codex`): `mattpocock/skills` (engineering/review), `emilkowalski/skills` (design/UI/motion), `thedavidweng/skills` (maintenance).
