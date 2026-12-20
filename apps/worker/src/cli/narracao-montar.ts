/**
 * Recebe a narração premium gerada FORA do sistema (Magnific/ElevenLabs, um arquivo por
 * fala; D-004) e monta a narração mestre do roteiro:
 *   1. confere se todos os arquivos chegaram (lista o que falta);
 *   2. trata cada fala com a MESMA cadeia de voz das frases-slot (corte de silêncio,
 *      audio.cadeiaVoz, loudnorm no alvo do roteiro);
 *   3. posiciona as falas, as pausas e as janelas dos slots (narracao.json);
 *   4. grava narracao-mestre.wav e referencia-voz.wav (para a clonagem local) no storage,
 *      e o mapa com os tempos em .render/relatorios/;
 *   5. com --gravar-roteiro, grava inicioMs/duracaoMaxMs dos slots no roteiro.json.
 *
 * Uso:
 *   pnpm --filter @noel/worker narracao:montar --lista                 (o que gerar no Magnific)
 *   pnpm --filter @noel/worker narracao:montar [--pasta <dir>] [--gravar-roteiro]
 *   pnpm --filter @noel/worker narracao:montar --simular               (ensaio com tons, sem Magnific)
 */
import "../env";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";
import { pendenciasDoTexto, planejarNarracao } from "@noel/core";
import { ffmpeg, loudnessIntegradaLufs, sondar } from "../ffmpeg";
import {
  audiosDaPasta, carregarNarracao, falas, listaDeGeracao, pastaDoRoteiro, pastaPadraoDaNarracao, textoFalado,
} from "../narracao";
import { filtroVoz } from "../render/voz";
import { criarStorage, raizDoRepo } from "../storage";
import { TTSFalso } from "../tts";

const { values } = parseArgs({
  options: {
    roteiro: { type: "string", default: "v1" },
    pasta: { type: "string" },
    lista: { type: "boolean", default: false },
    simular: { type: "boolean", default: false },
    "gravar-roteiro": { type: "boolean", default: false },
    "max-referencia-s": { type: "string", default: "12" },
  },
});
const versao = values.roteiro!;
const { narracao, roteiro } = await carregarNarracao(versao);
const raiz = raizDoRepo();
const pendencias = pendenciasDoTexto(narracao);

// ---------- 1. Lista do que gerar no Magnific ----------
if (values.lista) {
  const itens = listaDeGeracao(narracao, roteiro);
  const linhas = [
    `# Lista de geração — narração ${versao} (Magnific/ElevenLabs)`,
    "",
    `Gerada de assets/roteiro-${versao}/narracao.json. Instruções: docs/narracao-magnific.md.`,
    `Salve cada áudio com o NOME EXATO abaixo (+ .wav ou .mp3) em assets/roteiro-${versao}/narracao/.`,
    "",
    ...(pendencias.length ? ["**Antes de gerar, preencha:**", ...pendencias.map((p) => `- ${p}`), ""] : []),
    "| Arquivo | Tipo | Texto (copiar e colar) | Nota |",
    "|---|---|---|---|",
    ...itens.map((i) => `| \`${i.arquivo}\` | ${i.tipo} | ${i.texto.replaceAll("|", "\\|")} | ${i.nota ?? ""} |`),
    "",
    `Total: ${itens.length} arquivos, ${itens.reduce((s, i) => s + i.texto.length, 0)} caracteres.`,
  ];
  const destino = join(raiz, ".render", `narracao-${versao}-lista.md`);
  await mkdir(join(raiz, ".render"), { recursive: true });
  await writeFile(destino, linhas.join("\n") + "\n");
  console.log(linhas.join("\n"));
  console.log(`\nLista salva em ${relative(raiz, destino)}`);
  process.exit(0);
}

// ---------- 2. Onde estão os áudios ----------
let pasta = values.pasta ?? pastaPadraoDaNarracao(versao);
if (values.simular) {
  pasta = join(raiz, ".render", "narracao-simulada", versao);
  await mkdir(pasta, { recursive: true });
  const tts = new TTSFalso();
  for (const f of falas(narracao)) await tts.sintetizar(textoFalado(f.texto).replace(/\{[a-z]+\}/g, "catorze"), join(pasta, `${f.id}.wav`));
  console.log(`Simulação: ${falas(narracao).length} falas geradas com tom (sem voz real) em ${relative(raiz, pasta)}`);
}
const audios = await audiosDaPasta(pasta);
const faltam = falas(narracao).filter((f) => !audios.has(f.id)).map((f) => f.id);
if (faltam.length) {
  console.error(`Faltam ${faltam.length} de ${falas(narracao).length} falas em ${relative(raiz, pasta) || pasta}:`);
  for (const id of faltam) console.error(`  - ${id}`);
  console.error(`Veja o que gerar com: pnpm --filter @noel/worker narracao:montar --roteiro ${versao} --lista`);
  process.exit(2);
}
if (pendencias.length && !values.simular) console.warn(`Atenção: texto com pendências (os áudios podem estar desatualizados):\n- ${pendencias.join("\n- ")}`);

const alvo = roteiro.audio.loudnessAlvoLufs;
const cadeia = roteiro.audio.cadeiaVoz;
const temp = await mkdtemp(join(tmpdir(), "noel-narracao-"));
const storage = criarStorage();
try {
  // ---------- 3. Tratamento: o MESMO filtro das frases-slot ----------
  const tratados = new Map<string, { arquivo: string; duracaoMs: number }>();
  for (const f of falas(narracao)) {
    const saida = join(temp, `${f.id}.wav`);
    await ffmpeg(["-i", audios.get(f.id)!, "-af", filtroVoz(alvo, cadeia), "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", saida]);
    tratados.set(f.id, { arquivo: saida, duracaoMs: (await sondar(saida)).duracaoMs });
    process.stdout.write(".");
  }
  console.log(` ${tratados.size} falas tratadas (cadeia de voz: ${cadeia ? "sim" : "não"}; alvo ${alvo} LUFS)`);

  // ---------- 4. Posições ----------
  const plano = planejarNarracao(narracao.sequencia, (id) => tratados.get(id)!.duracaoMs);
  if (plano.problemas.length) throw new Error(`posições inválidas:\n- ${plano.problemas.join("\n- ")}`);

  // ---------- 5. Montagem: falas + silêncios exatos, concatenados ----------
  const partes: string[] = [];
  let cursor = 0;
  let n = 0;
  const silencio = async (ms: number) => {
    if (ms <= 0) return;
    const arq = join(temp, `sil-${n++}.wav`);
    await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", (ms / 1000).toFixed(3), "-c:a", "pcm_s16le", arq]);
    partes.push(arq);
  };
  for (const f of plano.falas) {
    await silencio(f.inicioMs - cursor);
    partes.push(tratados.get(f.id)!.arquivo);
    cursor = f.fimMs;
  }
  await silencio(plano.totalMs - cursor);
  const lista = join(temp, "lista.txt");
  await writeFile(lista, partes.map((p) => `file '${p.replaceAll("'", "'\\''")}'`).join("\n"));
  const mestre = join(temp, "narracao-mestre.wav");
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", lista, "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", mestre]);

  // ---------- 6. Referência para a clonagem local: voz SECA (sem cadeia), só as falas marcadas ----------
  // O Chatterbox usa só os primeiros ~10 s da referência: as primeiras falas marcadas pesam mais.
  const refs = falas(narracao).filter((f) => f.referencia);
  const maxRefMs = Number(values["max-referencia-s"]) * 1000;
  const partesRef: string[] = [];
  let somaRef = 0;
  for (const f of refs) {
    if (somaRef >= maxRefMs) break;
    const seca = join(temp, `ref-${f.id}.wav`);
    await ffmpeg(["-i", audios.get(f.id)!, "-af", filtroVoz(alvo), "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", seca]);
    const pausa = join(temp, `ref-pausa-${f.id}.wav`);
    await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", "0.35", "-c:a", "pcm_s16le", pausa]);
    partesRef.push(seca, pausa);
    somaRef += (await sondar(seca)).duracaoMs + 350;
  }
  const listaRef = join(temp, "lista-ref.txt");
  await writeFile(listaRef, partesRef.map((p) => `file '${p}'`).join("\n"));
  const referencia = join(temp, "referencia-voz.wav");
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", listaRef, "-c:a", "pcm_s16le", referencia]);

  // ---------- 7. Gravação ----------
  const caminhoRef = roteiro.audio.narracaoMestre.replace(/[^/]+$/, "referencia-voz.wav");
  await storage.salvar(mestre, roteiro.audio.narracaoMestre);
  await storage.salvar(referencia, caminhoRef);
  const lufs = await loudnessIntegradaLufs(mestre);
  const duracaoVideoMs = roteiro.cenas.every((c) => typeof c.duracaoMs === "number") ? roteiro.cenas.reduce((s, c) => s + c.duracaoMs, 0) : null;

  const mapa = {
    roteiro: versao,
    geradoEm: new Date().toISOString(),
    origem: values.simular ? "simulacao (tons, sem voz real)" : relative(raiz, pasta) || pasta,
    vozRegistrada: narracao.voz,
    cadeiaVoz: cadeia ?? null,
    loudnessAlvoLufs: alvo,
    loudnessMedidaLufs: Number(lufs.toFixed(1)),
    totalMs: plano.totalMs,
    duracaoVideoMs,
    referencia: { caminho: caminhoRef, falas: refs.map((f) => f.id), duracaoMs: somaRef },
    falas: plano.falas.map((f) => ({ ...f, cena: falas(narracao).find((x) => x.id === f.id)!.cena })),
    slots: plano.slots,
  };
  const dirRel = join(raiz, ".render", "relatorios");
  await mkdir(dirRel, { recursive: true });
  const arqMapa = join(dirRel, `narracao-${versao}-${mapa.geradoEm.replace(/[:.]/g, "-")}.json`);
  await writeFile(arqMapa, JSON.stringify(mapa, null, 2) + "\n");

  console.log(`\nNarração mestre: ${roteiro.audio.narracaoMestre} — ${(plano.totalMs / 1000).toFixed(1)} s, ${lufs.toFixed(1)} LUFS (alvo ${alvo})`);
  console.log(`Referência da clonagem: ${caminhoRef} — ${(somaRef / 1000).toFixed(1)} s de ${refs.length} falas`);
  console.log("Slots:");
  for (const s of plano.slots) console.log(`  ${s.id.padEnd(16)} início ${String(s.inicioMs).padStart(7)} ms · janela ${s.duracaoMaxMs} ms`);
  console.log("Cenas (início da 1ª fala → fim da última):");
  const porCena = new Map<string, { ini: number; fim: number }>();
  for (const f of mapa.falas) {
    const c = porCena.get(f.cena);
    porCena.set(f.cena, { ini: Math.min(c?.ini ?? Infinity, f.inicioMs), fim: Math.max(c?.fim ?? 0, f.fimMs) });
  }
  for (const [cena, t] of porCena) console.log(`  ${cena.padEnd(12)} ${(t.ini / 1000).toFixed(1).padStart(6)} s → ${(t.fim / 1000).toFixed(1).padStart(6)} s`);
  if (duracaoVideoMs !== null && plano.totalMs > duracaoVideoMs) console.warn(`Atenção: narração (${plano.totalMs} ms) maior que o vídeo (${duracaoVideoMs} ms).`);
  console.log(`Mapa: ${relative(raiz, arqMapa)}`);

  if (values["gravar-roteiro"]) {
    if (values.simular) throw new Error("--gravar-roteiro não combina com --simular (gravaria tempos de tons no roteiro)");
    const arqRoteiro = join(pastaDoRoteiro(versao), "roteiro.json");
    const bruto = JSON.parse(await readFile(arqRoteiro, "utf8")) as typeof roteiro;
    for (const s of bruto.slots) {
      const p = plano.slots.find((x) => x.id === s.id)!;
      s.inicioMs = p.inicioMs;
      s.duracaoMaxMs = p.duracaoMaxMs;
    }
    await writeFile(arqRoteiro, JSON.stringify(bruto, null, 2) + "\n");
    console.log(`Tempos dos slots gravados em ${relative(raiz, arqRoteiro)}`);
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
