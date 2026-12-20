// Gera UMA VEZ as falas fixas (sem nome) com a voz configurada e salva em
// assets/falas/, que vai junto no deploy. Assim só as falas com o nome
// custam TTS a cada pedido.
// Uso: ELEVENLABS_API_KEY=... ELEVENLABS_VOICE_ID=... node scripts/preparar-falas.js
import fs from "node:fs/promises";
import path from "node:path";
import { cenas } from "../lib/render.js";
import { falar, chaveFala, PASTA_FALAS } from "../lib/tts.js";
import { CONFIG } from "../lib/config.js";

await fs.mkdir(PASTA_FALAS, { recursive: true });
let caracteres = 0;
for (const cena of cenas) {
  for (const f of cena.falas) {
    if (/\{(nome|de)\}/.test(f.texto)) continue;
    const fala = await falar(f.texto);
    const destino = path.join(PASTA_FALAS, chaveFala(f.texto) + ".wav");
    if (fala.caminho !== destino) await fs.copyFile(fala.caminho, destino);
    if (fala.origem === "gerado") caracteres += f.texto.length;
    console.log(`${fala.origem.padEnd(7)} ${cena.id.padEnd(11)} ${f.texto}`);
  }
}
console.log(`\nVoz: ${CONFIG.tts.provedor} · ${caracteres} caracteres gerados agora · pasta ${PASTA_FALAS}`);
