/**
 * Confere um roteiro montado antes de usá-lo em pedidos:
 * manifesto coerente (inclui contagem de presentes), master no formato certo,
 * stems com a mesma duração e janelas dos slots em silêncio na narração.
 * Uso: pnpm --filter @noel/worker master:conferir --roteiro dev
 */
import "../env";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { duracaoTotalMs } from "@noel/core";
import { loudnessIntegradaLufs, sondar, trechosDeSilencio } from "../ffmpeg";
import { carregarRoteiro } from "../roteiro";
import { criarStorage } from "../storage";

const TOLERANCIA_MS = 100;
/** Folga nas bordas de cada janela (fades e "rabo" da fala anterior). */
const FOLGA_JANELA_MS = 30;
/** Distância máxima (LU) entre a narração mestre e o alvo das frases-slot. */
const TOLERANCIA_LOUDNESS_LU = 2;

const { values } = parseArgs({ options: { roteiro: { type: "string", default: process.env.ROTEIRO_VERSAO ?? "dev" } } });
const r = await carregarRoteiro(values.roteiro!); // já valida manifesto e contagem de presentes
const storage = criarStorage();
const pasta = await mkdtemp(join(tmpdir(), "noel-conferir-"));
const problemas: string[] = [];

try {
  const esperado = duracaoTotalMs(r);
  const master = await sondar(await storage.paraLocal(r.master, pasta));
  if (Math.abs(master.duracaoMs - esperado) > TOLERANCIA_MS) problemas.push(`master: ${master.duracaoMs} ms, esperado ${esperado} ms`);
  if (master.audio) problemas.push("master tem faixa de áudio (deve ser só vídeo)");
  const v = master.video;
  if (!v || v.codec !== "h264" || v.largura !== r.formato.largura || v.altura !== r.formato.altura || Math.round(v.fps) !== r.formato.fps) {
    problemas.push(`master fora do formato: ${JSON.stringify(v)}`);
  }

  const narracao = await storage.paraLocal(r.audio.narracaoMestre, pasta);
  for (const [nome, caminho] of Object.entries({ narracao: r.audio.narracaoMestre, trilha: r.audio.trilha, efeitos: r.audio.efeitos })) {
    const info = await sondar(await storage.paraLocal(caminho, pasta));
    if (Math.abs(info.duracaoMs - esperado) > TOLERANCIA_MS) problemas.push(`${nome}: ${info.duracaoMs} ms, esperado ${esperado} ms`);
    if (info.audio?.taxa !== 48000) problemas.push(`${nome}: taxa ${info.audio?.taxa} Hz (esperado 48000)`);
  }

  const lufs = await loudnessIntegradaLufs(narracao);
  if (!(Math.abs(lufs - r.audio.loudnessAlvoLufs) <= TOLERANCIA_LOUDNESS_LU)) {
    problemas.push(`narração a ${lufs} LUFS; alvo ${r.audio.loudnessAlvoLufs} ± ${TOLERANCIA_LOUDNESS_LU} (o nome soaria em outro volume)`);
  }

  const silencios = await trechosDeSilencio(narracao);
  for (const s of r.slots) {
    const ini = s.inicioMs + FOLGA_JANELA_MS;
    const fim = s.inicioMs + s.duracaoMaxMs - FOLGA_JANELA_MS;
    if (!silencios.some(([a, b]) => a <= ini && b >= fim)) {
      const perto = silencios.find(([a, b]) => b > s.inicioMs && a < s.inicioMs + s.duracaoMaxMs);
      problemas.push(`slot ${s.id}: narração não está em silêncio em ${ini}–${fim} ms${perto ? ` (silêncio encontrado: ${perto[0]}–${perto[1]} ms)` : ""}`);
    }
  }

  const presentes = r.cenas.reduce((s, c) => s + c.presentesEscondidos, 0);
  if (problemas.length) {
    console.error(`✗ roteiro ${r.roteiro} com problemas:\n- ${problemas.join("\n- ")}`);
    process.exitCode = 1;
  } else {
    console.log(`✓ roteiro ${r.roteiro} ok: ${esperado / 1000} s, ${r.cenas.length} cenas, ${presentes} presentes = contagem falada, ${r.slots.length} slots em silêncio, narração a ${lufs} LUFS`);
  }
} finally {
  await rm(pasta, { recursive: true, force: true });
}
