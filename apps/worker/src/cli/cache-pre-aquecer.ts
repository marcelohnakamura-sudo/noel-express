/**
 * Banco de nomes (E2b; D-003 e D-004): gera, com o TTS LOCAL (voz clonada da narração),
 * as frases de todos os slots de nome do roteiro para uma lista de nomes, e grava no
 * cache (storage + tabela tts_cache, origem "pre_aquecido"). Feito para rodar no Mac do dono.
 *
 *   pnpm --filter @noel/worker cache:pre-aquecer --lista assets/nomes/nomes-comuns.txt [--roteiro v1]
 *        [--limite 1000] [--campo nome|presenteador] [--provedor local] [--lote 50] [--simular]
 *
 * Pode ser interrompido e retomado: o que já está no cache é pulado.
 * Relatório: .render/relatorios/pre-aquecer-<data>.json
 */
import "../env";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import { parseArgs } from "node:util";
import { vozesDoRoteiro, type CampoSlot } from "@noel/core";
import { lerListaDeNomes } from "../banco/lista";
import { lerRoteiroBruto } from "../narracao";
import { criarStorage, raizDoRepo } from "../storage";
import { caminhoNoCache, criarTTS, padronizarParaCache, type ItemLote } from "../tts";

const { values } = parseArgs({
  options: {
    lista: { type: "string" },
    roteiro: { type: "string", default: process.env.ROTEIRO_VERSAO ?? "v1" },
    campo: { type: "string", default: "nome" },
    limite: { type: "string" },
    provedor: { type: "string", default: process.env.TTS_PROVEDOR ?? "local" },
    lote: { type: "string", default: "50" },
    "confirmo-custo": { type: "boolean", default: false },
    simular: { type: "boolean", default: false },
  },
});
const raiz = raizDoRepo();
if (!values.lista) {
  console.error("Uso: cache:pre-aquecer --lista assets/nomes/nomes-comuns.txt [--roteiro v1] [--limite N]");
  process.exit(2);
}
const campo = values.campo as CampoSlot;
if (campo !== "nome" && campo !== "presenteador") throw new Error("--campo: nome ou presenteador");

const API = new Set(["elevenlabs", "azure", "openai"]);
if (API.has(values.provedor!)) {
  console.error(
    `A D-004 definiu que os nomes saem SÓ de modelo local. Gerar o banco por "${values.provedor}" gasta créditos ` +
      `e contraria essa decisão: só com nova decisão do dono${values["confirmo-custo"] ? " (registrada em docs/DECISOES.md)." : " e --confirmo-custo."}`,
  );
  if (!values["confirmo-custo"]) process.exit(2);
}

// 1. Lista
const arqLista = isAbsolute(values.lista) ? values.lista : join(raiz, values.lista);
const lida = lerListaDeNomes(await readFile(arqLista, "utf8"), campo);
const limite = values.limite ? Number(values.limite) : Infinity;
const nomes = lida.nomes.slice(0, limite);

// 2. Roteiro e voz
const roteiro = await lerRoteiroBruto(values.roteiro!);
const slots = roteiro.slots.filter((s) => s.campo === campo);
if (!slots.length) throw new Error(`o roteiro ${values.roteiro} não tem slots de ${campo}`);
const tts = await criarTTS(process.env, values.simular ? "falso" : values.provedor);
if ("disponivel" in tts && typeof tts.disponivel === "function") {
  const d = await (tts.disponivel as () => Promise<{ ok: boolean; detalhe: string }>)();
  if (!d.ok) {
    console.error(`TTS "${values.provedor}" indisponível: ${d.detalhe}\nInstalação: scripts/tts-local/README.md`);
    process.exit(2);
  }
}
const vozes = roteiro.audio.vozMestre ? vozesDoRoteiro(roteiro) : [];
const avisoVoz = vozes.includes(tts.vozHash)
  ? null
  : `A voz ${tts.vozHash} ainda NÃO é a voz mestre nem compatível do roteiro ${values.roteiro}. O banco fica gravado, ` +
    `mas o worker só vai usá-lo depois que a voz for aprovada no teste cego de emenda e declarada em audio.vozesCompativeis.`;
if (avisoVoz) console.warn(`Atenção: ${avisoVoz}`);

// 3. O que falta gerar
const storage = criarStorage();
type Tarefa = { nome: string; chave: string; slotId: string; texto: string; caminho: string };
const tarefas: Tarefa[] = [];
let jaEmCache = 0;
for (const n of nomes) {
  for (const s of slots) {
    const texto = s.modelo.replaceAll(`{${campo}}`, n.exibicao);
    const caminho = caminhoNoCache(tts.vozHash, { roteiro: roteiro.roteiro, slotId: s.id, texto });
    if (await storage.existe(caminho)) jaEmCache++;
    else tarefas.push({ nome: n.exibicao, chave: n.chave, slotId: s.id, texto, caminho });
  }
}
console.log(
  `${lida.linhasLidas} linhas · ${lida.nomes.length} nomes válidos (${lida.recusados.length} recusados, ${lida.repetidos.length} repetidos)` +
    `${Number.isFinite(limite) ? ` · limite ${limite}` : ""} · ${slots.length} slots → ${tarefas.length} frases a gerar, ${jaEmCache} já em cache`,
);

// 4. Banco de dados (opcional: o cache funciona pelo storage; a tabela é o índice)
const sql = process.env.DATABASE_URL ? (await import("@noel/db")).criarConexao(undefined, { max: 2 }) : null;
const registrar = sql ? (await import("@noel/db")).registrarCacheTTS : null;
if (!sql) console.warn("DATABASE_URL não definida: grava só no storage (o índice tts_cache fica para quando houver banco).");

// 5. Geração em lotes
const temp = await mkdtemp(join(tmpdir(), "noel-preaquecer-"));
const tamanhoLote = Math.max(1, Number(values.lote));
const falhas: { nome: string; slotId: string; erro: string }[] = [];
let gerados = 0;
const t0 = Date.now();
try {
  for (let i = 0; i < tarefas.length; i += tamanhoLote) {
    const lote = tarefas.slice(i, i + tamanhoLote);
    const itens: ItemLote[] = lote.map((t, k) => ({ texto: t.texto, destino: join(temp, `${i + k}.orig.wav`) }));
    const resultados = tts.sintetizarLote
      ? await tts.sintetizarLote(itens)
      : await Promise.all(itens.map((it) => tts.sintetizar(it.texto, it.destino).then(() => ({ ok: true }), (e: Error) => ({ ok: false, erro: e.message }))));
    for (const [k, r] of resultados.entries()) {
      const t = lote[k]!;
      if (!r.ok) {
        falhas.push({ nome: t.nome, slotId: t.slotId, erro: (r as { erro?: string }).erro ?? "?" });
        continue;
      }
      try {
        const wav = join(temp, `${i + k}.wav`);
        await padronizarParaCache(itens[k]!.destino, wav);
        await storage.salvar(wav, t.caminho);
        await registrar?.(sql!, {
          caminho: t.caminho, vozHash: tts.vozHash, roteiroVersao: roteiro.roteiro, slotId: t.slotId,
          campo, nomeChave: t.chave, texto: t.texto, origem: "pre_aquecido",
        });
        gerados++;
      } catch (e) {
        falhas.push({ nome: t.nome, slotId: t.slotId, erro: e instanceof Error ? e.message.slice(0, 300) : String(e) });
      }
    }
    const feitos = Math.min(i + tamanhoLote, tarefas.length);
    const porFrase = (Date.now() - t0) / feitos;
    console.log(`  ${feitos}/${tarefas.length} · ${(porFrase / 1000).toFixed(2)} s por frase · faltam ~${Math.round(((tarefas.length - feitos) * porFrase) / 60000)} min`);
  }
} finally {
  await rm(temp, { recursive: true, force: true });
  await sql?.end();
}

// 6. Relatório
const caracteres = tarefas.reduce((s, t) => s + t.texto.length, 0);
const relatorio = {
  geradoEm: new Date().toISOString(),
  lista: relative(raiz, arqLista),
  roteiro: roteiro.roteiro,
  campo,
  provedor: values.simular ? "falso (simulação)" : values.provedor,
  vozHash: tts.vozHash,
  descricaoVoz: (tts as { descricao?: () => string }).descricao?.() ?? null,
  avisoVoz,
  linhasLidas: lida.linhasLidas,
  nomesValidos: lida.nomes.length,
  nomesProcessados: nomes.length,
  recusados: lida.recusados,
  repetidos: lida.repetidos,
  slots: slots.map((s) => s.id),
  jaEmCache,
  gerados,
  falhas,
  caracteres,
  custo: API.has(values.provedor!) && !values.simular ? `API: ${caracteres} caracteres (confira o preço no provedor)` : "zero (modelo local)",
  tempoS: Math.round((Date.now() - t0) / 1000),
  bancoDeDados: !!sql,
};
const dir = join(raiz, ".render", "relatorios");
await mkdir(dir, { recursive: true });
const arq = join(dir, `pre-aquecer-${relatorio.geradoEm.replace(/[:.]/g, "-")}.json`);
await writeFile(arq, JSON.stringify(relatorio, null, 2) + "\n");
console.log(`\nGerados ${gerados} · já em cache ${jaEmCache} · falhas ${falhas.length} · recusados ${lida.recusados.length} · custo ${relatorio.custo}`);
for (const f of falhas.slice(0, 10)) console.log(`  falha: ${f.nome} (${f.slotId}): ${f.erro}`);
for (const r of lida.recusados.slice(0, 10)) console.log(`  recusado (linha ${r.linha}): "${r.entrada}" — ${r.motivo}`);
console.log(`Relatório: ${relative(raiz, arq)}`);
process.exit(falhas.length ? 1 : 0);
