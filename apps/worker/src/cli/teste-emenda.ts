/**
 * Teste cego de EMENDA (D-004). Ver docs/teste-cego-voz/README.md.
 *
 * Gerar as amostras (custo zero: o clone é o modelo local; o resto já veio do Magnific):
 *   pnpm --filter @noel/worker teste-emenda [--roteiro v1] [--pasta <áudios do Magnific>] [--amostras 18]
 * Ensaio sem nenhum áudio real (tons): acrescente --simular (e --tts falso se não houver modelo local).
 * Apurar as respostas dos ouvintes (arquivos respostas-*.json dentro da pasta do teste):
 *   pnpm --filter @noel/worker teste-emenda --apurar .render/teste-emenda/<data>
 */
import "../env";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";
import { arquivoControle, type ItemNarracao, type Slot } from "@noel/core";
import { ffmpeg, sondar } from "../ffmpeg";
import { audiosDaPasta, carregarNarracao, falas, listaDeGeracao, pastaPadraoDaNarracao, textoFalado } from "../narracao";
import { finalizarClipe, normalizarClipe } from "../render/clipe";
import { planejarEncaixe } from "../render/plano";
import { filtroVoz } from "../render/voz";
import { criarStorage, raizDoRepo } from "../storage";
import { criarTTS, TTSFalso } from "../tts";
import {
  apurar, CRITERIOS_EMENDA, paginaTesteEmenda, selecionarAmostras, TIPOS_EMENDA, type AmostraEmenda, type RespostasOuvinte,
} from "../tts/teste-emenda";

const { values } = parseArgs({
  options: {
    roteiro: { type: "string", default: "v1" },
    pasta: { type: "string" },
    amostras: { type: "string", default: "18" },
    tts: { type: "string", default: "local" },
    simular: { type: "boolean", default: false },
    apurar: { type: "string" },
  },
});
const raiz = raizDoRepo();

// ---------------- Apuração ----------------
if (values.apurar) {
  const pasta = values.apurar;
  const gabarito = JSON.parse(await readFile(join(pasta, "gabarito-so-abrir-depois", "gabarito.json"), "utf8")) as {
    teste: string;
    amostras: AmostraEmenda[];
    clone: { vozHash: string };
  };
  const respostas: RespostasOuvinte[] = [];
  for (const dir of [pasta, join(pasta, "respostas")]) {
    for (const nome of await readdir(dir).catch(() => [] as string[])) {
      if (/^respostas-.*\.json$/.test(nome)) respostas.push(JSON.parse(await readFile(join(dir, nome), "utf8")) as RespostasOuvinte);
    }
  }
  const r = apurar(gabarito.amostras, respostas, gabarito.teste);
  const pct = (v: number) => `${Math.round(v * 100)}%`.padStart(5);
  console.log(`Teste ${gabarito.teste}: ${r.ouvintes} ouvintes`);
  console.log("Percebeu corte/troca de voz:");
  for (const t of TIPOS_EMENDA) console.log(`  ${t.padEnd(9)} ${pct(r.porTipo[t].taxa)}  (${r.porTipo[t].perceberam}/${r.porTipo[t].respostas})`);
  console.log("Clone por trecho:");
  for (const [t, v] of Object.entries(r.porTrechoClone)) console.log(`  ${t.padEnd(12)} ${pct(v.taxa)}  (${v.perceberam}/${v.respostas})`);
  console.log(r.veredito.passou ? "\nVEREDITO: passou nos critérios sugeridos." : `\nVEREDITO: não passou:\n- ${r.veredito.motivos.join("\n- ")}`);
  if (r.veredito.passou) console.log(`Se o dono aprovar, declare a voz clonada em audio.vozesCompativeis do roteiro: "${gabarito.clone.vozHash}"`);
  await writeFile(join(pasta, "apuracao.json"), JSON.stringify({ criterios: CRITERIOS_EMENDA, ...r }, null, 2) + "\n");
  process.exit(0);
}

// ---------------- Geração ----------------
const versao = values.roteiro!;
const { narracao, roteiro } = await carregarNarracao(versao);
const alvo = roteiro.audio.loudnessAlvoLufs;
const cadeia = roteiro.audio.cadeiaVoz;
let pasta = values.pasta ?? pastaPadraoDaNarracao(versao);

if (values.simular) {
  pasta = join(raiz, ".render", "narracao-simulada", versao);
  await mkdir(pasta, { recursive: true });
  const falso = new TTSFalso();
  const existentes = await audiosDaPasta(pasta);
  for (const item of listaDeGeracao(narracao, roteiro)) {
    if (!existentes.has(item.arquivo)) await falso.sintetizar(textoFalado(item.texto).replace(/\{[a-z]+\}/g, "catorze"), join(pasta, `${item.arquivo}.wav`));
  }
  console.log(`Simulação: falas e controles com tom (sem voz real) em ${relative(raiz, pasta)}`);
}

const amostras = selecionarAmostras(narracao.testeEmenda.trechos.map((t) => t.id), narracao.testeEmenda.nomes, Number(values.amostras));
const trechos = new Map(narracao.testeEmenda.trechos.map((t) => [t.id, t]));
const slots = new Map(roteiro.slots.map((s) => [s.id, s]));
const frase = (a: AmostraEmenda) => {
  const s = slots.get(trechos.get(a.trecho)!.slot)!;
  return s.modelo.replaceAll(`{${s.campo}}`, a.nome);
};

// O que precisa existir na pasta
const audios = await audiosDaPasta(pasta);
const precisa = new Set<string>();
for (const a of amostras) {
  const t = trechos.get(a.trecho)!;
  if (a.tipo === "continua") precisa.add(arquivoControle("continua", a.trecho, a.nome));
  else precisa.add(t.antes).add(t.depois);
  if (a.tipo === "premium") precisa.add(arquivoControle("frase", a.trecho, a.nome));
}
const faltam = [...precisa].filter((id) => !audios.has(id));
if (faltam.length) {
  console.error(`Faltam ${faltam.length} áudios do Magnific em ${relative(raiz, pasta) || pasta}:\n  - ${faltam.join("\n  - ")}`);
  console.error(`Lista completa do que gerar: pnpm --filter @noel/worker narracao:montar --roteiro ${versao} --lista`);
  process.exit(2);
}

// O clone: TTS local com a referência da narração (custo zero)
const tts = await criarTTS(process.env, values.tts);
if ("disponivel" in tts && typeof tts.disponivel === "function") {
  const d = await (tts.disponivel as () => Promise<{ ok: boolean; detalhe: string }>)();
  if (!d.ok) {
    console.error(`Modelo local indisponível: ${d.detalhe}\nInstalação: scripts/tts-local/README.md. Ensaio sem modelo: --tts falso.`);
    process.exit(2);
  }
}
if (values.tts !== "local" && !values.simular) console.warn(`Atenção: o clone está vindo de "${values.tts}", não do modelo local. Só serve de ensaio.`);

/** Pausas da sequência entre dois itens (ms). */
function pausaEntre(seq: ItemNarracao[], de: number, ate: number): number {
  return seq.slice(de + 1, ate).reduce((s, i) => s + (i.tipo === "pausa" ? i.ms : 0), 0);
}

const id = new Date().toISOString().replace(/[:.]/g, "-");
const saida = join(raiz, ".render", "teste-emenda", id);
const temp = await mkdtemp(join(tmpdir(), "noel-emenda-"));
const storage = criarStorage();
const trilha = (await storage.existe(roteiro.audio.trilha)) ? await storage.paraLocal(roteiro.audio.trilha, temp) : null;
await mkdir(join(saida, "amostras"), { recursive: true });
await mkdir(join(saida, "gabarito-so-abrir-depois"), { recursive: true });

try {
  // 1. frases clonadas, num lote só
  const clones = amostras.filter((a) => a.tipo === "clone");
  const itens = clones.map((a) => ({ texto: frase(a), destino: join(temp, `clone-${a.rotulo}.wav`) }));
  if (tts.sintetizarLote) {
    const r = await tts.sintetizarLote(itens);
    const falhas = r.map((x, i) => (x.ok ? null : `${clones[i]!.nome}: ${x.erro}`)).filter(Boolean);
    if (falhas.length) throw new Error(`o modelo local falhou em:\n- ${falhas.join("\n- ")}`);
  } else for (const it of itens) await tts.sintetizar(it.texto, it.destino);
  console.log(`${clones.length} frases clonadas geradas (${tts.vozHash})`);

  // 2. cada amostra
  const tratada = async (arquivo: string, nome: string) => {
    const out = join(temp, `${nome}.trat.wav`);
    await ffmpeg(["-i", arquivo, "-af", filtroVoz(alvo, cadeia), "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", out]);
    return { arquivo: out, duracaoMs: (await sondar(out)).duracaoMs };
  };
  const silencio = async (ms: number, nome: string) => {
    const out = join(temp, `${nome}.sil.wav`);
    await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", (Math.max(ms, 1) / 1000).toFixed(3), "-c:a", "pcm_s16le", out]);
    return out;
  };
  const avisos: string[] = [];
  for (const a of amostras) {
    const t = trechos.get(a.trecho)!;
    const slot = slots.get(t.slot)! as Slot;
    const janela = narracao.sequencia.find((i) => i.tipo === "slot" && i.slot === t.slot) as { janelaMs: number };
    const base = `amostra-${a.rotulo}`; // nome curto: as funções abaixo já gravam em temp
    let montada: string;
    let inicioNome = 0;
    if (a.tipo === "continua") {
      montada = (await tratada(audios.get(arquivoControle("continua", a.trecho, a.nome))!, base)).arquivo;
    } else {
      const seq = narracao.sequencia;
      const iAntes = seq.findIndex((i) => i.tipo === "fala" && i.id === t.antes);
      const iSlot = seq.findIndex((i) => i.tipo === "slot" && i.slot === t.slot);
      const iDepois = seq.findIndex((i) => i.tipo === "fala" && i.id === t.depois);
      const p1 = iAntes < iSlot ? pausaEntre(seq, iAntes, iSlot) : 0;
      const p2 = iSlot < iDepois ? pausaEntre(seq, iSlot, iDepois) : 0;
      const antes = await tratada(audios.get(t.antes)!, `${base}-antes`);
      const depois = await tratada(audios.get(t.depois)!, `${base}-depois`);
      const fonte = a.tipo === "clone" ? join(temp, `clone-${a.rotulo}.wav`) : audios.get(arquivoControle("frase", a.trecho, a.nome))!;
      // exatamente o caminho do render: normalizar (mesma cadeia) → encaixar → fades
      const norm = await normalizarClipe(fonte, alvo, temp, `${base}-nome`, cadeia);
      const enc = planejarEncaixe(norm.duracaoMs, { duracaoMaxMs: janela.janelaMs, alinhamento: slot.alinhamento });
      if (enc.acao === "fallback") {
        avisos.push(`amostra ${a.rotulo} (${a.tipo}, ${a.nome}): frase longa demais para a janela; amostra descartada`);
        continue;
      }
      const clipe = await finalizarClipe(norm.arquivo, enc.atempo, enc.duracaoFinalMs, temp, `${base}-nome`);
      // a ordem da sequência decide se o nome vem antes ou depois de cada fala
      const pedacos: string[] = [];
      const blocoNome = [await silencio(enc.deslocamentoMs, `${base}-d1`), clipe, await silencio(janela.janelaMs - enc.deslocamentoMs - enc.duracaoFinalMs, `${base}-d2`)];
      if (iAntes < iSlot) {
        pedacos.push(antes.arquivo, await silencio(p1, `${base}-p1`), ...blocoNome, await silencio(p2, `${base}-p2`), depois.arquivo);
        inicioNome = antes.duracaoMs + p1;
      } else {
        pedacos.push(...blocoNome, await silencio(p2, `${base}-p2`), depois.arquivo);
      }
      const lista = join(temp, `${base}.txt`);
      await writeFile(lista, pedacos.map((p) => `file '${p}'`).join("\n"));
      montada = join(temp, `${base}.wav`);
      await ffmpeg(["-f", "concat", "-safe", "0", "-i", lista, "-c:a", "pcm_s16le", montada]);
    }
    // trilha por baixo, no nível do vídeo real, a partir do ponto do slot no roteiro (se já houver)
    const final = join(saida, "amostras", `${a.rotulo}.m4a`);
    if (trilha) {
      const inicioTrilha = typeof slot.inicioMs === "number" ? Math.max(0, slot.inicioMs - inicioNome) / 1000 : 0;
      await ffmpeg([
        "-i", montada, "-ss", inicioTrilha.toFixed(3), "-i", trilha,
        "-filter_complex", "[0:a][1:a]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95:level=false[a]",
        "-map", "[a]", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", final,
      ]);
    } else {
      await ffmpeg(["-i", montada, "-c:a", "aac", "-b:a", "160k", "-ar", "48000", final]);
    }
    process.stdout.write(".");
  }
  console.log();
  const usadas = amostras.filter((a) => !avisos.some((w) => w.startsWith(`amostra ${a.rotulo} `)));
  await writeFile(join(saida, "index.html"), paginaTesteEmenda(id, usadas.map((a) => ({ rotulo: a.rotulo, arquivo: `amostras/${a.rotulo}.m4a` }))));
  const ttsInfo = tts as { descricao?: () => string; referenciaHash?: string | null };
  await writeFile(
    join(saida, "gabarito-so-abrir-depois", "gabarito.json"),
    JSON.stringify(
      {
        teste: id,
        roteiro: versao,
        origemNarracao: values.simular ? "simulacao (tons)" : relative(raiz, pasta) || pasta,
        clone: { provedor: values.tts, vozHash: tts.vozHash, descricao: ttsInfo.descricao?.() ?? null, referenciaHash: ttsInfo.referenciaHash ?? null },
        vozPremium: narracao.voz,
        cadeiaVoz: cadeia ?? null,
        trilha: trilha ? roteiro.audio.trilha : null,
        criterios: CRITERIOS_EMENDA,
        amostras: usadas.map((a) => ({ ...a, frase: frase(a) })),
        avisos,
      },
      null,
      2,
    ) + "\n",
  );
  await copyFile(join(raiz, "docs", "teste-cego-voz", "README.md"), join(saida, "COMO-FAZER.md")).catch(() => {});
  for (const w of avisos) console.warn(`Aviso: ${w}`);
  console.log(`\n${usadas.length} amostras em ${relative(raiz, saida)}`);
  console.log(`Ouvintes: abrir index.html (no celular, com fone), responder e baixar respostas-<apelido>.json.`);
  console.log(`Junte os arquivos de resposta nessa pasta e apure: pnpm --filter @noel/worker teste-emenda --apurar ${relative(raiz, saida)}`);
} finally {
  await rm(temp, { recursive: true, force: true });
}
