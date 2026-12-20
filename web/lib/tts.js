// Texto → fala. Provedores: fal (produção: Kokoro pt-BR "pm_santa"), elevenlabs, espeak (desenvolvimento) e
// silencio (testes sem nenhum motor de voz). Tudo passa por cache:
//  1. assets/falas/<hash>.wav — falas fixas geradas uma vez (scripts/preparar-falas.js)
//  2. <tmp>/tts/<hash>.wav    — cache da instância (nomes repetidos)
import crypto from "node:crypto";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { CONFIG } from "./config.js";
import { ffmpeg } from "./ffmpeg.js";
import { TAXA, lerWav } from "./audio.js";

const run = promisify(execFile);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const PASTA_FALAS = path.join(RAIZ, "assets", "falas");

function identidadeVoz() {
  const p = CONFIG.tts.provedor;
  if (p === "fal") return [p, CONFIG.tts.fal.modelo, CONFIG.tts.fal.voz, CONFIG.tts.fal.velocidade];
  if (p === "elevenlabs") return [p, CONFIG.tts.elevenlabs.voz, CONFIG.tts.elevenlabs.modelo];
  return [p];
}

export function chaveFala(texto) {
  return crypto.createHash("sha1")
    .update(JSON.stringify([identidadeVoz(), texto])).digest("hex").slice(0, 16);
}

// A conta do fal tem limite de requisições simultâneas: no máximo 4 por instância,
// e nova tentativa com espera quando o fal responde 429 (limite) ou 5xx.
const MAX_SIMULTANEAS = 4;
let emAndamento = 0;
const fila = [];
async function comVaga(fn) {
  if (emAndamento >= MAX_SIMULTANEAS) await new Promise((ok) => fila.push(ok));
  emAndamento++;
  try { return await fn(); }
  finally { emAndamento--; fila.shift()?.(); }
}

class ErroTemporario extends Error {}

async function falTts(texto, destino) {
  const { chave, modelo, voz, velocidade } = CONFIG.tts.fal;
  const r = await fetch(`https://fal.run/${modelo}`, {
    method: "POST", signal: AbortSignal.timeout(60_000),
    headers: { Authorization: `Key ${chave || "proxy-injected"}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: texto, voice: voz, speed: velocidade }),
  });
  if (r.status === 429 || r.status >= 500)
    throw new ErroTemporario(`fal ${r.status}: ${(await r.text()).slice(0, 200)}`);
  if (!r.ok) throw new Error(`fal ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const url = (await r.json())?.audio?.url;
  if (!url) throw new Error("fal: resposta sem áudio");
  const a = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!a.ok) throw new Error(`fal (download) ${a.status}`);
  await fs.writeFile(destino, Buffer.from(await a.arrayBuffer()));
}

async function gerarBruto(texto, destino) {
  const p = CONFIG.tts.provedor;
  if (p === "fal") {
    for (let tentativa = 1; ; tentativa++) {
      try { await comVaga(() => falTts(texto, destino)); break; }
      catch (e) {
        const temporario = e instanceof ErroTemporario || e.name === "TimeoutError" || e.name === "TypeError";
        if (!temporario || tentativa >= 4) throw e;
        await new Promise((ok) => setTimeout(ok, 400 * 2 ** tentativa));   // 0,8 s, 1,6 s, 3,2 s
      }
    }
  } else if (p === "elevenlabs") {
    const { chave, voz, modelo } = CONFIG.tts.elevenlabs;
    if (!voz) throw new Error("Defina ELEVENLABS_VOICE_ID.");
    const r = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voz}?output_format=pcm_24000`,
      { method: "POST",
        headers: { "xi-api-key": chave || "via-proxy", "Content-Type": "application/json" },
        body: JSON.stringify({ text: texto, model_id: modelo,
          voice_settings: { stability: 0.5, similarity_boost: 0.8 } }) });
    if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const pcm = Buffer.from(await r.arrayBuffer());
    const cru = destino + ".pcm";
    await fs.writeFile(cru, pcm);
    await ffmpeg(["-f", "s16le", "-ar", 24000, "-ac", 1, "-i", cru, destino]);
    await fs.rm(cru);
  } else if (p === "espeak") {
    await run("espeak-ng", ["-v", "pt-br", "-s", "140", "-p", "25", "-w", destino, texto]);
  } else if (p === "silencio") {
    const dur = Math.max(0.4, texto.length * 0.055);
    await ffmpeg(["-f", "lavfi", "-i", `anullsrc=r=${TAXA}:cl=mono`, "-t", dur.toFixed(2), destino]);
  } else {
    throw new Error("TTS_PROVEDOR desconhecido: " + p);
  }
}

/** Devolve { caminho, amostras, origem } da fala já limpa e no formato padrão. */
export async function falar(texto) {
  const chave = chaveFala(texto);
  const fixo = path.join(PASTA_FALAS, chave + ".wav");
  if (existsSync(fixo)) return { caminho: fixo, amostras: await lerWav(fixo), origem: "asset" };

  const pasta = path.join(CONFIG.tmp, "tts");
  const final = path.join(pasta, chave + ".wav");
  if (existsSync(final)) return { caminho: final, amostras: await lerWav(final), origem: "cache" };

  await fs.mkdir(pasta, { recursive: true });
  const bruto = path.join(pasta, `${chave}.${crypto.randomUUID()}.bruto.wav`);
  await gerarBruto(texto, bruto);
  if (CONFIG.tts.provedor === "silencio") {
    await ffmpeg(["-i", bruto, "-ar", TAXA, "-ac", 1, "-c:a", "pcm_s16le", final]);
    await fs.rm(bruto, { force: true });
    return { caminho: final, amostras: await lerWav(final), origem: "gerado" };
  }
  // corta o silêncio das pontas e suaviza as bordas (sem estalo na mixagem)
  const limpa = "silenceremove=start_periods=1:start_threshold=-50dB,areverse," +
    "silenceremove=start_periods=1:start_threshold=-50dB,afade=t=in:d=0.015,areverse," +
    "afade=t=in:d=0.015";
  const tmp = final + `.${crypto.randomUUID()}.tmp.wav`;
  await ffmpeg(["-i", bruto, "-af", limpa, "-ar", TAXA, "-ac", 1, "-c:a", "pcm_s16le", tmp]);
  await fs.rename(tmp, final);
  await fs.rm(bruto, { force: true });
  return { caminho: final, amostras: await lerWav(final), origem: "gerado" };
}

/** Acelera uma fala para caber na janela (até 1,3x); devolve as amostras. */
export async function encaixar(fala, janelaS) {
  const dur = fala.amostras.length / TAXA;
  if (dur <= janelaS) return fala.amostras;
  const tempo = Math.min(1.3, dur / janelaS).toFixed(3);
  const pasta = path.join(CONFIG.tmp, "tts");
  const destino = path.join(pasta, path.basename(fala.caminho, ".wav") + `.x${tempo}.wav`);
  if (!existsSync(destino)) {
    await fs.mkdir(pasta, { recursive: true });
    await ffmpeg(["-i", fala.caminho, "-af", `atempo=${tempo}`,
      "-ar", TAXA, "-ac", 1, "-c:a", "pcm_s16le", destino]);
  }
  return lerWav(destino);
}
