import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";

export function hashParametros(partes: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify(partes)).digest("hex").slice(0, 12);
}

/** POST que devolve áudio binário; erro traz o corpo (sem a chave). */
export async function baixarAudio(url: string, init: RequestInit, destino: string, timeoutMs = 30000): Promise<void> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`TTS ${new URL(url).host} → HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  await writeFile(destino, Buffer.from(await r.arrayBuffer()));
}

export function exigir(env: Record<string, string | undefined>, nome: string): string {
  const v = env[nome];
  if (!v) throw new Error(`variável ${nome} ausente no .env`);
  return v;
}
