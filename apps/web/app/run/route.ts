import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const pkg = process.env.AGENTRECAP_CLI_NPM_PKG || "agentrecap-cli";
  const version = process.env.AGENTRECAP_CLI_VERSION || "1.0.0";
  const releaseUrl =
    process.env.AGENTRECAP_CLI_RELEASE_URL ||
    `https://github.com/satyam-mishra-pce/agentrecap/releases/download/cli-v${version}/agentrecap.mjs`;
  const sha256 = process.env.AGENTRECAP_CLI_SHA256 || "";

  const script = `#!/bin/sh
# AgentRecap ${version} bootstrapper (100% local scan, zero raw logs uploaded)
# Audit source: https://github.com/satyam-mishra-pce/agentrecap
set -eu

if command -v bunx >/dev/null 2>&1; then
  exec bunx ${pkg}@${version} "$@"
fi

if command -v npx >/dev/null 2>&1; then
  exec npx -y ${pkg}@${version} "$@"
fi

if command -v node >/dev/null 2>&1; then
  TMP_FILE="$(mktemp "\${TMPDIR:-/tmp}/agentrecap.XXXXXX.mjs")"
  trap 'rm -f "$TMP_FILE"' EXIT
  curl -fsSL "${releaseUrl}" -o "$TMP_FILE"
${
  sha256
    ? `  if command -v shasum >/dev/null 2>&1; then
    echo "${sha256}  $TMP_FILE" | shasum -a 256 -c - >/dev/null
  elif command -v sha256sum >/dev/null 2>&1; then
    echo "${sha256}  $TMP_FILE" | sha256sum -c - >/dev/null
  fi`
    : `  # Set AGENTRECAP_CLI_SHA256 on release to enforce checksum verification`
}
  exec node "$TMP_FILE" "$@"
fi

echo "AgentRecap requires Node.js (>= 18.18) or Bun. Install from https://nodejs.org" >&2
exit 1
`;

  return new NextResponse(script, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
    },
  });
}
