// Áudio no formato único do projeto: WAV PCM 16 bits, mono, 48 kHz.
import fs from "node:fs/promises";

export const TAXA = 48000;

export async function lerWav(caminho) {
  const buf = await fs.readFile(caminho);
  // procura o bloco "data" (o cabeçalho pode ter blocos extras)
  let i = 12;
  while (i < buf.length - 8) {
    const id = buf.toString("ascii", i, i + 4);
    const tam = buf.readUInt32LE(i + 4);
    if (id === "data") {
      const pcm = buf.subarray(i + 8, i + 8 + tam);
      return new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length));
    }
    i += 8 + tam + (tam % 2);
  }
  throw new Error("WAV sem dados: " + caminho);
}

export async function gravarWav(caminho, amostras) {
  const dados = Buffer.from(amostras.buffer, amostras.byteOffset, amostras.byteLength);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + dados.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(TAXA, 24); h.writeUInt32LE(TAXA * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(dados.length, 40);
  await fs.writeFile(caminho, Buffer.concat([h, dados]));
}

/** Soma `clipe` dentro de `pista` a partir do segundo `inicio`, sem estourar. */
export function mixar(pista, clipe, inicio) {
  const off = Math.round(inicio * TAXA);
  for (let i = 0; i < clipe.length && off + i < pista.length; i++) {
    const v = pista[off + i] + clipe[i];
    pista[off + i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
  }
}
