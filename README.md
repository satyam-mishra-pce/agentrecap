# AgentRecap

**Your 2026 coding agents, exposed.** 100% local analytics across Claude Code, OpenAI Codex, Antigravity, Pi, Cursor, OpenCode, Cline, Roo Code, Gemini CLI, Hermes, Goose, Amp, Copilot CLI, Aider, and Windsurf.

## Privacy

- The scan is read-only and makes no network calls.
- The CLI opens your recap in the browser. The data travels in the URL fragment, which browsers do not send to the server, so nothing is uploaded until you press publish.
- Publishing sends a 2 to 4 KB JSON summary (`RecapPayloadV1`). "See what gets sent" shows it first.
- Logs, source code, file paths and repo names are never sent. The recap may show you one of your own prompts. It is only sent if you choose to keep it in.
- You can take a published recap down or delete it from its page, or with `--delete`.
- `--offline`, `--json` and `--local-html` print or save the result and stop there.

## Quick Start

```bash
npx agentrecap-cli
```

Without the browser:

```bash
npx agentrecap-cli --offline
npx agentrecap-cli --local-html
npx agentrecap-cli --agent --no-open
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
