/**
 * Teste cego de voz do Papai Noel (plano §5.5; protocolo em docs/teste-cego-voz/README.md).
 *
 * SEM --confirmo-custo: só mostra o plano (amostras, caracteres por provedor,
 * chaves faltando). Não chama nenhum provedor.
 * COM --confirmo-custo: gera as amostras nos provedores escolhidos (GASTA créditos:
 * só com aprovação do dono e chaves dele no .env).
 *
 *   pnpm --filter @noel/worker teste-voz
 *   pnpm --filter @noel/worker teste-voz --provedores elevenlabs,azure,openai --confirmo-custo
 */
import "../env";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ffmpeg } from "../ffmpeg";
import { normalizarClipe } from "../render/clipe";
import { raizDoRepo } from "../storage";
import { TTSFalso, type ProvedorTTS } from "../tts";
import { TTSAzure } from "../tts/provedores/azure";
import { TTSElevenLabs } from "../tts/provedores/elevenlabs";
import { TTSOpenAI } from "../tts/provedores/openai";
import { caracteres, paginaDeEscuta, planejarAmostras, sortearLetras, type FrasesTeste } from "../tts/teste-cego";

type Candidato = { id: string; variaveis: string[]; criar: () => ProvedorTTS & { descricao: () => string } };

const CANDIDATOS: Candidato[] = [
  { id: "elevenlabs", variaveis: ["TTS_ELEVENLABS_API_KEY", "TTS_ELEVENLABS_VOZ_ID"], criar: () => new TTSElevenLabs() },
  { id: "azure", variaveis: ["TTS_AZURE_KEY", "TTS_AZURE_REGIAO"], criar: () => new TTSAzure() },
  { id: "openai", variaveis: ["TTS_OPENAI_API_KEY"], criar: () => new TTSOpenAI() },
];
// Ensaio sem custo do próprio script (fora da lista padrão): --provedores falso
const ENSAIO: Candidato = { id: "falso", variaveis: [], criar: () => Object.assign(new TTSFalso(), { descricao: () => "TTS falso (ensaio)" }) };

const LUFS = -16;
const PAUSA_EMENDA_S = 0.25;

const { values } = parseArgs({
  options: {
    provedores: { type: "string", default: CANDIDATOS.map((c) => c.id).join(",") },
    "confirmo-custo": { type: "boolean", default: false },
  },
});

const escolhidos = values.provedores!.split(",").map((id) => {
  const c = [...CANDIDATOS, ENSAIO].find((x) => x.id === id.trim());
  if (!c) throw new Error(`provedor desconhecido: ${id} (opções: ${CANDIDATOS.map((x) => x.id).join(", ")})`);
  return c;
});

const frases = JSON.parse(await readFile(join(raizDoRepo(), "docs/teste-cego-voz/frases.json"), "utf8")) as FrasesTeste;
const { pedacos, amostras } = planejarAmostras(frases);
const totalChars = caracteres(pedacos);

console.log(`Teste cego de voz — ${amostras.length} amostras por voz, ${pedacos.length} sínteses, ${totalChars} caracteres por voz.`);
for (const c of escolhidos) {
  const faltando = c.variaveis.filter((v) => !process.env[v]);
  console.log(`  - ${c.id}: ${totalChars} caracteres · ${faltando.length ? `faltam no .env: ${faltando.join(", ")}` : "chaves presentes"}`);
}

if (!values["confirmo-custo"]) {
  console.log("\nModo de planejamento: nenhum provedor foi chamado. Para gerar (gasta créditos), rode com --confirmo-custo após a aprovação do dono.");
  process.exit(0);
}

const semChave = escolhidos.filter((c) => c.variaveis.some((v) => !process.env[v]));
if (semChave.length) {
  console.error(`Recusado: faltam chaves para ${semChave.map((c) => c.id).join(", ")}.`);
  process.exit(2);
}

const sorteio = sortearLetras(escolhidos);
const saida = join(raizDoRepo(), ".render/teste-cego-voz", new Date().toISOString().replace(/[:.]/g, "-"));
const temp = await mkdtemp(join(tmpdir(), "noel-voz-"));
await mkdir(join(saida, "gabarito-so-abrir-depois"), { recursive: true });

try {
  for (const { letra, candidato } of sorteio) {
    const tts = candidato.criar();
    const pasta = join(saida, `voz-${letra}`);
    await mkdir(pasta, { recursive: true });
    // 1. sínteses, cada uma normalizada no mesmo alvo (volume igual = comparação justa)
    const norm = new Map<string, string>();
    for (const p of pedacos) {
      const bruto = join(temp, `${letra}-${p.id}.audio`);
      await tts.sintetizar(p.texto, bruto);
      norm.set(p.id, (await normalizarClipe(bruto, LUFS, temp, `${letra}-${p.id}`)).arquivo);
      process.stdout.write(".");
    }
    // 2. amostras (a emenda cola narração + pausa + frase com o nome, como no vídeo)
    for (const a of amostras) {
      const arquivos = a.pedacos.map((id) => norm.get(id)!);
      const destino = join(pasta, `${a.id}.m4a`);
      if (arquivos.length === 1) {
        await ffmpeg(["-i", arquivos[0]!, "-c:a", "aac", "-b:a", "128k", destino]);
      } else {
        await ffmpeg([
          "-i", arquivos[0]!, "-f", "lavfi", "-t", String(PAUSA_EMENDA_S), "-i", "anullsrc=r=48000:cl=stereo", "-i", arquivos[1]!,
          "-filter_complex", "[0:a][1:a][2:a]concat=n=3:v=0:a=1[a]", "-map", "[a]", "-c:a", "aac", "-b:a", "128k", destino,
        ]);
      }
    }
    console.log(` voz ${letra} pronta`);
  }

  await writeFile(join(saida, "index.html"), paginaDeEscuta(sorteio.map((s) => s.letra), amostras));
  await writeFile(
    join(saida, "gabarito-so-abrir-depois", "gabarito.json"),
    JSON.stringify(Object.fromEntries(sorteio.map(({ letra, candidato }) => [letra, candidato.criar().descricao()])), null, 2),
  );
  console.log(`\nAmostras em ${saida}\nAbra index.html para ouvir; preencha docs/teste-cego-voz/ficha-de-avaliacao.md; só então abra o gabarito.`);
} finally {
  await rm(temp, { recursive: true, force: true });
}
