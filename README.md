# AgentRecap

**Your 2026 coding agents, exposed.** 100% local analytics across Claude Code, OpenAI Codex, Antigravity, Pi, Cursor, OpenCode, Cline, Roo Code, Gemini CLI, Hermes, Goose, Amp, Copilot CLI, Aider, and Windsurf.

- **100% Local Scan:** Opens local agent logs strictly read-only with zero network calls during scanning.
- **Zero Raw Logs Uploaded:** No prompts, source code, file paths, or repo names ever leave your machine. Only an inspectable ~2–4 KB anonymized JSON summary (`RecapPayloadV1`) is uploaded if you opt in.
- **Zero-Upload Modes:** Run `--offline`, `--json`, `--agent`, or `--local-html` to never touch the network.

## Quick Start

```bash
npx agentrecap-cli
```

Or run non-interactively / offline:

```bash
npx agentrecap-cli --offline
npx agentrecap-cli --local-html
npx agentrecap-cli --agent
```

## Monorepo Structure

```text
apps/
  web/          # Next.js web app (@agentrecap/web) + ATProto lexicons + Supabase SQL
packages/
  cli/          # Publishable npm CLI (agentrecap-cli)
  shared/       # Shared types, Zod schemas, pricing, deterministic story engine (@agentrecap/shared)
tests/          # Vitest test suite
```

## Development

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm test
pnpm dev:web
```

## License

MIT
