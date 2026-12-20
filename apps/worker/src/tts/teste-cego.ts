/**
 * Planejamento do teste cego de voz (docs/teste-cego-voz). Funções puras.
 */
import { randomInt } from "node:crypto";

export interface FrasesTeste {
  versao: number;
  frasePadrao: string;
  nomes: string[];
  trechoNarracao: string;
  emenda: { antes: string; frase: string; nomes: string[] };
}

export interface Pedaco {
  /** Nome do arquivo da síntese (sem extensão). */
  id: string;
  texto: string;
}

export interface Amostra {
  id: string;
  titulo: string;
  tipo: "narracao" | "nome" | "emenda";
  /** Pedaços sintetizados que compõem a amostra (2 na emenda: narração + frase). */
  pedacos: string[];
}

export function slug(t: string): string {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function planejarAmostras(f: FrasesTeste): { pedacos: Pedaco[]; amostras: Amostra[] } {
  const pedacos = new Map<string, Pedaco>();
  const add = (id: string, texto: string) => {
    pedacos.set(id, { id, texto });
    return id;
  };
  const amostras: Amostra[] = [];
  amostras.push({ id: "00-narracao", titulo: "Trecho de narração (personagem)", tipo: "narracao", pedacos: [add("narracao", f.trechoNarracao)] });
  f.nomes.forEach((nome, i) => {
    const id = `${String(i + 1).padStart(2, "0")}-${slug(nome)}`;
    amostras.push({ id, titulo: `Nome: ${nome}`, tipo: "nome", pedacos: [add(`frase-${slug(nome)}`, f.frasePadrao.replaceAll("{nome}", nome))] });
  });
  const antes = add("emenda-antes", f.emenda.antes);
  f.emenda.nomes.forEach((nome, i) => {
    amostras.push({
      id: `9${i}-emenda-${slug(nome)}`,
      titulo: `Emenda (narração + nome colado): ${nome}`,
      tipo: "emenda",
      pedacos: [antes, add(`emenda-${slug(nome)}`, f.emenda.frase.replaceAll("{nome}", nome))],
    });
  });
  return { pedacos: [...pedacos.values()], amostras };
}

export function caracteres(pedacos: Pedaco[]): number {
  return pedacos.reduce((s, p) => s + [...p.texto].length, 0);
}

/** Letras sorteadas (A, B, C…) para cada candidato: quem ouve não sabe qual é qual. */
export function sortearLetras<T>(candidatos: T[], aleatorio: (n: number) => number = randomInt): { letra: string; candidato: T }[] {
  const ordem = [...candidatos];
  for (let i = ordem.length - 1; i > 0; i--) {
    const j = aleatorio(i + 1);
    [ordem[i], ordem[j]] = [ordem[j]!, ordem[i]!];
  }
  return ordem.map((candidato, i) => ({ letra: String.fromCharCode(65 + i), candidato }));
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Página local de escuta: amostras lado a lado por item, vozes só por letra. */
export function paginaDeEscuta(letras: string[], amostras: Amostra[]): string {
  const linhas = amostras
    .map(
      (a) => `<section><h2>${esc(a.titulo)}</h2>${letras
        .map((l) => `<div class="v"><b>Voz ${l}</b><audio controls preload="none" src="voz-${l}/${a.id}.m4a"></audio></div>`)
        .join("")}</section>`,
    )
    .join("\n");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Teste cego de voz — Papai Noel</title>
<style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:0 auto;padding:1rem;background:#fff8ef}h1{color:#c8102e}
section{background:#fff;border-radius:12px;padding:.75rem 1rem;margin:.75rem 0}h2{font-size:1rem;margin:.25rem 0 .5rem}
.v{display:flex;align-items:center;gap:.75rem;margin:.35rem 0}.v audio{flex:1;min-width:0}</style></head><body>
<h1>Teste cego de voz</h1><p>Ouça sem saber qual provedor é qual. Anote as notas na ficha (<code>ficha-de-avaliacao.md</code>) e só depois abra o gabarito.</p>
${linhas}
</body></html>`;
}

/**
 * Emenda mista (D-003): narração de uma voz + nome gerado por OUTRA voz.
 * Para cada voz de API: narração dela + nome da voz local (cenário "banco local, voz mestre da API").
 * Para a voz local: narração local + nome da primeira voz de API (cenário inverso).
 * Toda letra recebe uma "variação 2", para a ausência não denunciar qual letra é a local.
 */
export function planejarMisturas(
  sorteio: { letra: string; id: string }[],
  idLocal = "local",
): { letraNarracao: string; letraNome: string }[] {
  const local = sorteio.find((s) => s.id === idLocal);
  // No ensaio sem custo, o "falso" faz o papel de voz de API.
  const apis = sorteio.filter((s) => s.id !== idLocal);
  if (!local || apis.length === 0) return [];
  return sorteio.map((s) => ({ letraNarracao: s.letra, letraNome: s.id === idLocal ? apis[0]!.letra : local.letra }));
}

export function amostrasMistas(f: FrasesTeste): Amostra[] {
  return f.emenda.nomes.map((nome, i) => ({
    id: `95-emenda-v2-${slug(nome)}-${i}`,
    titulo: `Emenda, variação 2: ${nome}`,
    tipo: "emenda" as const,
    pedacos: ["emenda-antes", `emenda-${slug(nome)}`],
  }));
}
