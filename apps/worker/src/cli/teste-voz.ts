/**
 * Teste cego de voz do Papai Noel (plano §5.5; protocolo em docs/teste-cego-voz/README.md).
 *
 * SEM --confirmo-custo: só mostra o plano (amostras, caracteres por provedor,
 * chaves faltando). Não chama nenhum provedor.
 * COM --confirmo-custo: gera as amostras nos provedores escolhidos (GASTA créditos:
 * só com aprovação do dono e chaves dele no .env).
 *
 *   pnpm --filter @noel/worker teste-voz
 *   pnpm --filter @noel/worker teste-voz --provedores elevenlabs,azure,openai,local --confirmo-custo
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
import { TTSLocal } from "../tts/provedores/local";
import { TTSAzure } from "../tts/provedores/azure";
import { TTSElevenLabs } from "../tts/provedores/elevenlabs";
import { TTSOpenAI } from "../tts/provedores/openai";
import { amostrasMistas, caracteres, paginaDeEscuta, planejarAmostras, planejarMisturas, sortearLetras, type FrasesTeste } from "../tts/teste-cego";

type Candidato = {
  id: string;
  variaveis: string[];
  criar: () => ProvedorTTS & { descricao: () => string };
  /** Pré-requisito que não é chave (ex.: Python + modelo local instalados). */
  verificar?: () => Promise<{ ok: boolean; detalhe: string }>;
  custoZero?: boolean;
};

const CANDIDATOS: Candidato[] = [
  { id: "elevenlabs", variaveis: ["TTS_ELEVENLABS_API_KEY", "TTS_ELEVENLABS_VOZ_ID"], criar: () => new TTSElevenLabs() },
  { id: "azure", variaveis: ["TTS_AZURE_KEY", "TTS_AZURE_REGIAO"], criar: () => new TTSAzure() },
  { id: "openai", variaveis: ["TTS_OPENAI_API_KEY"], criar: () => new TTSOpenAI() },
  // D-003: modelo local (Kokoro no Mac), custo zero. Ver scripts/tts-local/README.md
  { id: "local", variaveis: [], criar: () => new TTSLocal(), verificar: () => new TTSLocal().disponivel(), custoZero: true },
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
const indisponiveis = new Map<string, string>();
for (const c of escolhidos) {
  const faltando = c.variaveis.filter((v) => !process.env[v]);
  const v = c.verificar ? await c.verificar() : { ok: true, detalhe: "" };
  if (faltando.length) indisponiveis.set(c.id, `faltam no .env: ${faltando.join(", ")}`);
  else if (!v.ok) indisponiveis.set(c.id, `não instalado (${v.detalhe.slice(0, 120)})`);
  const custo = c.custoZero ? "custo zero" : `${totalChars} caracteres pagos`;
  console.log(`  - ${c.id}: ${custo} · ${indisponiveis.get(c.id) ?? "pronto"}`);
}
if (escolhidos.some((c) => c.id === "local") && escolhidos.length > 1) {
  console.log(`  + emenda mista (D-003): ${frases.emenda.nomes.length} amostras extras por voz, sem novas sínteses`);
}

if (!values["confirmo-custo"]) {
  console.log("\nModo de planejamento: nenhum provedor foi chamado. Para gerar (gasta créditos), rode com --confirmo-custo após a aprovação do dono.");
  process.exit(0);
}

if (indisponiveis.size) {
  console.error(`Recusado: ${[...indisponiveis].map(([id, m]) => `${id} (${m})`).join("; ")}.`);
  process.exit(2);
}

const sorteio = sortearLetras(escolhidos);
const saida = join(raizDoRepo(), ".render/teste-cego-voz", new Date().toISOString().replace(/[:.]/g, "-"));
const temp = await mkdtemp(join(tmpdir(), "noel-voz-"));
await mkdir(join(saida, "gabarito-so-abrir-depois"), { recursive: true });

async function emendar(narracao: string, nome: string, destino: string) {
  await ffmpeg([
    "-i", narracao, "-f", "lavfi", "-t", String(PAUSA_EMENDA_S), "-i", "anullsrc=r=48000:cl=stereo", "-i", nome,
    "-filter_complex", "[0:a][1:a][2:a]concat=n=3:v=0:a=1[a]", "-map", "[a]", "-c:a", "aac", "-b:a", "128k", destino,
  ]);
}

try {
  const normPorLetra = new Map<string, Map<string, string>>();
  for (const { letra, candidato } of sorteio) {
    const tts = candidato.criar();
    const pasta = join(saida, `voz-${letra}`);
    await mkdir(pasta, { recursive: true });
    // 1. sínteses (em lote quando o provedor permite: o local carrega o modelo uma vez)
    const brutos = pedacos.map((p) => ({ texto: p.texto, destino: join(temp, `${letra}-${p.id}.wav`) }));
    if (tts.sintetizarLote) {
      const r = await tts.sintetizarLote(brutos, () => process.stdout.write("."));
      const falhas = r.filter((x) => !x.ok);
      if (falhas.length) throw new Error(`voz ${letra}: ${falhas.length} frases falharam (${falhas[0]!.erro})`);
    } else {
      for (const b of brutos) {
        await tts.sintetizar(b.texto, b.destino);
        process.stdout.write(".");
      }
    }
    // 2. cada síntese normalizada no mesmo alvo (volume igual = comparação justa)
    const norm = new Map<string, string>();
    for (const [i, p] of pedacos.entries()) {
      norm.set(p.id, (await normalizarClipe(brutos[i]!.destino, LUFS, temp, `${letra}-${p.id}`)).arquivo);
    }
    normPorLetra.set(letra, norm);
    // 3. amostras (a emenda cola narração + pausa + frase com o nome, como no vídeo)
    for (const a of amostras) {
      const arquivos = a.pedacos.map((id) => norm.get(id)!);
      const destino = join(pasta, `${a.id}.m4a`);
      if (arquivos.length === 1) await ffmpeg(["-i", arquivos[0]!, "-c:a", "aac", "-b:a", "128k", destino]);
      else await emendar(arquivos[0]!, arquivos[1]!, destino);
    }
    console.log(` voz ${letra} pronta`);
  }

  // 4. emenda mista (D-003): narração de uma voz + nome de outra
  const misturas = planejarMisturas(sorteio.map(({ letra, candidato }) => ({ letra, id: candidato.id })));
  const mistas = misturas.length ? amostrasMistas(frases) : [];
  for (const m of misturas) {
    for (const a of mistas) {
      const narr = normPorLetra.get(m.letraNarracao)!.get(a.pedacos[0]!)!;
      const nome = normPorLetra.get(m.letraNome)!.get(a.pedacos[1]!)!;
      await emendar(narr, nome, join(saida, `voz-${m.letraNarracao}`, `${a.id}.m4a`));
    }
  }

  await writeFile(join(saida, "index.html"), paginaDeEscuta(sorteio.map((s) => s.letra), [...amostras, ...mistas]));
  await writeFile(
    join(saida, "gabarito-so-abrir-depois", "gabarito.json"),
    JSON.stringify(
      {
        vozes: Object.fromEntries(sorteio.map(({ letra, candidato }) => [letra, candidato.criar().descricao()])),
        vozHash: Object.fromEntries(sorteio.map(({ letra, candidato }) => [letra, candidato.criar().vozHash])),
        emendaVariacao2: Object.fromEntries(misturas.map((m) => [m.letraNarracao, `narração da voz ${m.letraNarracao} + nome gerado pela voz ${m.letraNome}`])),
      },
      null,
      2,
    ),
  );
  console.log(`\nAmostras em ${saida}\nAbra index.html para ouvir; preencha docs/teste-cego-voz/ficha-de-avaliacao.md; só então abra o gabarito.`);
} finally {
  await rm(temp, { recursive: true, force: true });
}
