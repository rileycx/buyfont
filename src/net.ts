import { ensure, BuyfontError } from './types.js';

export async function fetchBytes(
  url: string,
  init: RequestInit = {},
  maxBytes = 4_000_000,
): Promise<Buffer> {
  const host = new URL(url).hostname;
  try {
    const r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15_000) });
    if (!r.ok) {
      await r.body?.cancel();
      throw new BuyfontError(
        `${host} returned HTTP ${r.status}.${r.status === 429 ? ' Try again later.' : ''}`,
      );
    }
    ensure(
      r.body && Number(r.headers.get('content-length') || 0) <= maxBytes,
      'Unexpected download size.',
    );
    const parts: Uint8Array[] = [];
    const reader = r.body.getReader();
    let n = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        n += value.length;
        ensure(n <= maxBytes, 'Download exceeded the file size limit.');
        parts.push(value);
      }
    } finally {
      await reader.cancel();
    }
    return Buffer.concat(parts, n);
  } catch (e) {
    if (e instanceof BuyfontError) throw e;
    throw new BuyfontError(`Cannot reach ${host}. Check your connection and try again.`);
  }
}
export async function fetchJson(url: string, init?: RequestInit, limit?: number): Promise<unknown> {
  const raw = await fetchBytes(url, init, limit);
  try {
    return JSON.parse(raw.toString()) as unknown;
  } catch {
    throw new BuyfontError(`Unexpected response from ${new URL(url).hostname}.`);
  }
}
