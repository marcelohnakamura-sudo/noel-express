/**
 * Gera clipes e stems PROVISÓRIOS para um roteiro (padrão: "dev"), para
 * desenvolver e testar o pipeline sem os assets finais.
 *   - cada cena: fundo de uma cor + N caixas ("presentes") = presentesEscondidos
 *   - narração mestre: tom "falado" contínuo, com SILÊNCIO nas janelas dos slots
 *   - trilha: acorde suave; efeitos: silêncio
 * Uso: pnpm --filter @noel/worker assets:provisorios [--roteiro dev]
 */
import "../env";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { duracaoTotalMs, type Roteiro } from "@noel/core";
import { ffmpeg } from "../ffmpeg";
import { criarStorage, raizDoRepo } from "../storage";

const { values } = parseArgs({ options: { roteiro: { type: "string", default: "dev" } } });
const versao = values.roteiro!;
const r = JSON.parse(await readFile(join(raizDoRepo(), "assets", `roteiro-${versao}`, "roteiro.json"), "utf8")) as Roteiro;
if (r.status !== "provisorio") throw new Error(`roteiro ${versao} não é provisório: recuso sobrescrever assets reais`);

const storage = criarStorage();
const pasta = await mkdtemp(join(tmpdir(), "noel-assets-"));
const cores = ["0x8b1e2d", "0x1f5f46", "0x23395b", "0x6b3e26", "0x40235e", "0x1d5c63", "0x7a5c12", "0x5b1f3d", "0x2e4a1f"];
const { largura: W, altura: H, fps } = r.formato;

try {
  for (const [i, cena] of r.cenas.entries()) {
    const caixas = Array.from({ length: cena.presentesEscondidos }, (_, k) => {
      const x = Math.round(((k * 7 + i * 3) % 10) / 10 * (W - 200) + 40);
      const y = Math.round(((k * 5 + i * 2) % 6) / 6 * (H - 240) + 60);
      return `drawbox=x=${x}:y=${y}:w=140:h=140:color=0xf2c14e@1:t=fill,drawbox=x=${x + 60}:y=${y}:w=20:h=140:color=0xc8102e@1:t=fill`;
    });
    // barra que cresce: mostra a passagem do tempo dentro da cena
    const barra = `drawbox=x=0:y=${H - 24}:w='iw*t/${cena.duracaoMs / 1000}':h=24:color=white@0.6:t=fill`;
    const arquivo = join(pasta, `${cena.id}.mp4`);
    await ffmpeg([
      "-f", "lavfi", "-i", `color=c=${cores[i % cores.length]}:s=${W}x${H}:r=${fps}:d=${cena.duracaoMs / 1000}`,
      "-vf", [...caixas, barra].join(","),
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-an", arquivo,
    ]);
    await storage.salvar(arquivo, cena.arquivo);
    console.log(`cena ${cena.id} (${cena.presentesEscondidos} presentes) → ${cena.arquivo}`);
  }

  const total = duracaoTotalMs(r) / 1000;
  const silencios = r.slots.map((s) => `between(t,${s.inicioMs / 1000},${(s.inicioMs + s.duracaoMaxMs) / 1000})`).join("+");
  const narracao = join(pasta, "narracao.wav");
  await ffmpeg([
    "-f", "lavfi", "-i", `sine=f=170:d=${total}:sample_rate=48000`,
    // silêncios ANTES do loudnorm (ele desloca o tempo); loudnorm no mesmo alvo das frases-slot: sem isso a emenda fica audível (risco nº 1)
    "-af", `tremolo=f=4:d=0.8,volume=0:enable='${silencios}',loudnorm=I=${r.audio.loudnessAlvoLufs}:TP=-1.5:LRA=11,aresample=48000`,
    "-ac", "2", "-c:a", "pcm_s16le", narracao,
  ]);
  await storage.salvar(narracao, r.audio.narracaoMestre);

  const trilha = join(pasta, "trilha.wav");
  await ffmpeg([
    "-f", "lavfi", "-i", `sine=f=262:d=${total}:sample_rate=48000`,
    "-f", "lavfi", "-i", `sine=f=330:d=${total}:sample_rate=48000`,
    "-f", "lavfi", "-i", `sine=f=392:d=${total}:sample_rate=48000`,
    "-filter_complex", "amix=inputs=3:normalize=0,volume=0.03", "-ac", "2", "-c:a", "pcm_s16le", trilha,
  ]);
  await storage.salvar(trilha, r.audio.trilha);

  const efeitos = join(pasta, "efeitos.wav");
  await ffmpeg(["-f", "lavfi", "-i", `anullsrc=r=48000:cl=stereo`, "-t", String(total), "-c:a", "pcm_s16le", efeitos]);
  await storage.salvar(efeitos, r.audio.efeitos);

  console.log(`stems de áudio (${total} s) gravados. Próximo passo: master:montar --roteiro ${versao}`);
} finally {
  await rm(pasta, { recursive: true, force: true });
}
