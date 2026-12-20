/**
 * Monta uma lista de nomes (um por linha, mais frequentes primeiro) a partir de:
 *   --decadas 2000,2010   ranking do IBGE (API pública "Nomes no Brasil", Censo 2010), ambos os sexos
 *   --csv arquivo.csv     rankings baixados de outras fontes (ex.: registro civil), repetível
 * e grava em --saida (padrão: assets/nomes/nomes-ibge.txt). Rodar no Mac: neste ambiente de
 * desenvolvimento o site do IBGE está bloqueado, então a parte da API não foi testada de verdade.
 *
 *   pnpm --filter @noel/worker nomes:ibge --decadas 2000,2010
 *   pnpm --filter @noel/worker nomes:ibge --csv r2023.csv --csv r2024.csv --coluna nome --coluna-frequencia total
 */
import { readFile, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, relative } from "node:path";
import { parseArgs } from "node:util";
import { semAcento, validarNomeCrianca } from "@noel/core";
import { raizDoRepo } from "../storage";

const { values } = parseArgs({
  options: {
    decadas: { type: "string" },
    csv: { type: "string", multiple: true },
    coluna: { type: "string", default: "nome" },
    "coluna-frequencia": { type: "string" },
    saida: { type: "string", default: "assets/nomes/nomes-ibge.txt" },
  },
});
const raiz = raizDoRepo();
const abs = (p: string) => (isAbsolute(p) ? p : join(raiz, p));

/** chave sem acento → { exibição, frequência somada, primeira posição vista } */
const nomes = new Map<string, { exibicao: string; frequencia: number; ordem: number; fontes: Set<string> }>();
let ordem = 0;
let semAcentoProvavel = 0;
function somar(bruto: string, frequencia: number, fonte: string) {
  const v = validarNomeCrianca(bruto);
  if (!v.ok) return;
  // junta "JOAO" (IBGE, sem acento) com "João": mesma pessoa, a grafia acentuada vence
  const chave = semAcento(v.nome.chave);
  const atual = nomes.get(chave);
  if (atual) {
    atual.frequencia += frequencia;
    atual.fontes.add(fonte);
    // prefere a grafia com acento, se alguma fonte trouxer
    if (/[^\x00-\x7f]/.test(v.nome.exibicao) && !/[^\x00-\x7f]/.test(atual.exibicao)) atual.exibicao = v.nome.exibicao;
  } else nomes.set(chave, { exibicao: v.nome.exibicao, frequencia, ordem: ordem++, fontes: new Set([fonte]) });
}

// ---- IBGE ----
for (const decada of (values.decadas ?? "").split(",").map((d) => d.trim()).filter(Boolean)) {
  for (const sexo of ["M", "F"]) {
    const url = `https://servicodados.ibge.gov.br/api/v2/censos/nomes/ranking?decada=${decada}&sexo=${sexo}`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const dados = (await r.json()) as { res?: { nome: string; frequencia: number }[] }[];
      const lista = dados.flatMap((d) => d.res ?? []);
      for (const item of lista) {
        if (!/[^\x00-\x7f]/.test(item.nome)) semAcentoProvavel++;
        somar(item.nome, item.frequencia, `ibge-${decada}-${sexo}`);
      }
      console.log(`IBGE ${decada} ${sexo}: ${lista.length} nomes`);
    } catch (e) {
      console.error(`IBGE ${decada} ${sexo}: falhou (${e instanceof Error ? e.message : e}). URL: ${url}`);
    }
  }
}

// ---- CSV ----
for (const arquivo of values.csv ?? []) {
  const linhas = (await readFile(abs(arquivo), "utf8")).split(/\r?\n/).filter((l) => l.trim());
  const sep = (linhas[0]!.match(/;/g)?.length ?? 0) > (linhas[0]!.match(/,/g)?.length ?? 0) ? ";" : ",";
  const cab = linhas[0]!.split(sep).map((c) => c.trim().replace(/^"|"$/g, "").toLowerCase());
  const iNome = cab.indexOf(values.coluna!.toLowerCase());
  const iFreq = values["coluna-frequencia"] ? cab.indexOf(values["coluna-frequencia"].toLowerCase()) : -1;
  if (iNome < 0) throw new Error(`${arquivo}: coluna "${values.coluna}" não encontrada (cabeçalho: ${cab.join(", ")})`);
  let n = 0;
  for (const [i, l] of linhas.slice(1).entries()) {
    const c = l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
    const freq = iFreq >= 0 ? Number(c[iFreq]?.replace(/\./g, "")) || 0 : linhas.length - i; // sem frequência: a ordem vale
    somar(c[iNome] ?? "", freq, abs(arquivo).startsWith(raiz) ? relative(raiz, abs(arquivo)) : basename(arquivo));
    n++;
  }
  console.log(`${arquivo}: ${n} linhas`);
}

if (!nomes.size) {
  console.error("Nenhum nome obtido. Use --decadas (IBGE) e/ou --csv.");
  process.exit(2);
}
const ordenados = [...nomes.values()].sort((a, b) => b.frequencia - a.frequencia || a.ordem - b.ordem);
const cabecalho = [
  `# Gerado por nomes:ibge em ${new Date().toISOString().slice(0, 10)} — ${ordenados.length} nomes, mais frequentes primeiro.`,
  `# Fontes: ${[...new Set(ordenados.flatMap((n) => [...n.fontes]))].join(", ")}`,
  ...(semAcentoProvavel
    ? ["# ATENÇÃO: o IBGE publica os nomes SEM acento (JOAO, VITORIA). Revise antes de gerar: o TTS fala o que está escrito (João, Vitória)."]
    : []),
  "# Revise a lista antes de gerar o banco (assets/nomes/README.md).",
];
await writeFile(abs(values.saida!), [...cabecalho, ...ordenados.map((n) => n.exibicao)].join("\n") + "\n");
console.log(`Lista com ${ordenados.length} nomes em ${values.saida}`);
