# agentrecap-cli

**Your 2026 coding agents, exposed.** 100% local analytics across Claude Code, OpenAI Codex, Antigravity, Pi, Cursor, OpenCode, Cline, Roo Code, Gemini CLI, Hermes, Goose, Amp, Copilot CLI, Aider, and Windsurf.

## Usage

```bash
npx agentrecap-cli
```

### Common Options

- `--year <YYYY>` — Target year (default: `2026`)
- `--offline` — Scan locally and print terminal card with zero network calls
- `--local-html` — Save a zero-upload local HTML preview (`./agentrecap-<year>.html`)
- `--agent` — Non-interactive Markdown summary for coding agents
- `--json` — Print raw anonymized `RecapPayloadV1` JSON to stdout
- `--publish` — Non-interactive publish (unlisted by default; add `--public --name "Your Name"` for Public Gallery)
- `--make-public` / `--make-unlisted` / `--delete` — Manage your last published recap

## Privacy

- All scanning runs 100% locally in strictly read-only mode.
- Raw prompts, code, file paths, and repo names are never uploaded.
- Inspect the exact ~2–4 KB JSON summary before publishing.

Source & full specification: https://github.com/satyam-mishra-pce/agentrecap

## License

MIT
