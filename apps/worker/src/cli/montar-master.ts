/**
 * Etapa A (uma vez por roteiro): normaliza as cenas e concatena num master
 * SEM áudio, no formato do manifesto. Os stems de áudio são produzidos à parte
 * (narração mestre, trilha, efeitos) com a mesma duração.
 * Uso: pnpm --filter @noel/worker master:montar --roteiro dev
 */
import "../env";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ffmpeg } from "../ffmpeg";
import { carregarRoteiro } from "../roteiro";
import { criarStorage } from "../storage";

const { values } = parseArgs({ options: { roteiro: { type: "string", default: process.env.ROTEIRO_VERSAO ?? "dev" } } });
const r = await carregarRoteiro(values.roteiro!);
const storage = criarStorage();
const pasta = await mkdtemp(join(tmpdir(), "noel-master-"));
const { largura: W, altura: H, fps } = r.formato;

try {
  const t0 = performance.now();
  const entradas = await Promise.all(r.cenas.map((c) => storage.paraLocal(c.arquivo, pasta)));
  // Cada cena: escala/encaixa no quadro, fps fixo, e corta/estende para a duração exata do manifesto.
  const filtros = r.cenas.map(
    (c, i) =>
      `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,` +
      `fps=${fps},setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=1,trim=duration=${c.duracaoMs / 1000},setpts=PTS-STARTPTS[v${i}]`,
  );
  filtros.push(`${r.cenas.map((_, i) => `[v${i}]`).join("")}concat=n=${r.cenas.length}:v=1:a=0[v]`);
  const saida = join(pasta, "master.mp4");
  await ffmpeg([
    ...entradas.flatMap((e) => ["-i", e]),
    "-filter_complex", filtros.join(";"),
    "-map", "[v]", "-an",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-profile:v", "high", "-pix_fmt", "yuv420p",
    "-g", String(fps * 2), "-movflags", "+faststart",
    saida,
  ]);
  await storage.salvar(saida, r.master);
  console.log(`master ${r.roteiro} → ${r.master} em ${((performance.now() - t0) / 1000).toFixed(1)} s. Próximo passo: master:conferir`);
} finally {
  await rm(pasta, { recursive: true, force: true });
}
