# agentrecap-cli

**Your 2026 coding agents, exposed.** 100% local analytics across Claude Code, OpenAI Codex, Antigravity, Pi, Cursor, OpenCode, Cline, Roo Code, Gemini CLI, Hermes, Goose, Amp, Copilot CLI, Aider, and Windsurf.

## Usage

```bash
npx agentrecap-cli
```

It scans your logs and opens your recap in the browser. Nothing is uploaded until you press publish there.

### Common Options

- `--year <YYYY>` — Target year (default: `2026`)
- `--offline` — Scan locally and print terminal card with zero network calls
- `--local-html` — Save a zero-upload local HTML preview (`./agentrecap-<year>.html`)
- `--agent` — Markdown summary for coding agents, then opens your recap
- `--no-open` — Do not open the browser
- `--json` — Print raw anonymized `RecapPayloadV1` JSON to stdout
- `--publish` — Non-interactive publish (unlisted by default; add `--public --name "Your Name"` to put it on the homepage wall)
- `--make-public` / `--make-unlisted` / `--delete` — Manage your last published recap

## Privacy

- All scanning runs 100% locally in strictly read-only mode.
- Logs, code, file paths, and repo names are never uploaded.
- One of your prompts can appear in the recap, and only if you choose to keep it in.
- "See what gets sent" shows the exact 2 to 4 KB JSON summary before you publish.

Source & full specification: https://github.com/satyam-mishra-pce/agentrecap

## License

MIT
