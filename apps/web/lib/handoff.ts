import { parseHandoff, type Handoff } from "@agentrecap/shared";

function bytes(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64url.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Unpacks what the CLI put in the URL fragment. Null when it was cut short or tampered with. */
export async function readHandoff(packed: string): Promise<Handoff | null> {
  try {
    const stream = new Blob([bytes(packed)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return parseHandoff(await new Response(stream).text());
  } catch {
    return null;
  }
}
