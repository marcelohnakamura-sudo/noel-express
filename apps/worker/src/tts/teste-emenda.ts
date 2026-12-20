/**
 * Teste cego de EMENDA (D-004): o nome gerado pelo modelo local, encaixado na narração
 * real do Magnific/ElevenLabs, passa sem o ouvinte perceber o corte?
 *
 * Três tipos de amostra, todas com o mesmo trecho (fala antes → nome → fala depois):
 *   clone     nome gerado LOCALMENTE (voz clonada), encaixado como no vídeo real
 *   premium   nome gerado no Magnific (mesma voz premium), encaixado do mesmo jeito
 *   continua  trecho inteiro numa tomada só no Magnific (sem montagem nenhuma)
 * O ouvinte não sabe o tipo nem onde estaria a emenda; responde "ouvi corte ou troca de voz?".
 *
 * Leitura: clone ≈ premium → a voz clonada não acrescenta emenda perceptível.
 *          premium ≫ continua → o problema é a MONTAGEM (pausas, fades, trilha), não a voz.
 */
import { randomInt } from "node:crypto";

export const TIPOS_EMENDA = ["clone", "premium", "continua"] as const;
export type TipoEmenda = (typeof TIPOS_EMENDA)[number];

export interface AmostraEmenda {
  /** Rótulo público: "01", "02"... (não revela nada). */
  rotulo: string;
  tipo: TipoEmenda;
  trecho: string;
  nome: string;
}

/**
 * Escolhe `total` amostras equilibradas entre tipos e trechos, com nomes variados, e
 * embaralha. Cada combinação trecho × nome aparece em no máximo um tipo, para o ouvinte
 * não comparar duas versões do mesmo nome lado a lado.
 */
export function selecionarAmostras(
  trechos: string[],
  nomes: string[],
  total: number,
  aleatorio: (n: number) => number = randomInt,
): AmostraEmenda[] {
  const combinacoes = trechos.flatMap((trecho) => nomes.map((nome) => ({ trecho, nome })));
  embaralhar(combinacoes, aleatorio);
  // intercala os trechos para cada tipo receber trechos variados
  combinacoes.sort((a, b) => trechos.indexOf(a.trecho) - trechos.indexOf(b.trecho));
  const porTrecho = trechos.map((t) => combinacoes.filter((c) => c.trecho === t));
  const intercalado: { trecho: string; nome: string }[] = [];
  for (let i = 0; intercalado.length < combinacoes.length; i++) for (const lista of porTrecho) if (lista[i]) intercalado.push(lista[i]!);
  const n = Math.min(total, intercalado.length);
  // tipo gira a cada "rodada" de trechos: cada trecho recebe todos os tipos (e não só um)
  const T = trechos.length;
  const escolhidas = intercalado
    .slice(0, n)
    .map((c, i) => ({ ...c, tipo: TIPOS_EMENDA[(i + Math.floor(i / T)) % TIPOS_EMENDA.length]! }));
  embaralhar(escolhidas, aleatorio);
  return escolhidas.map((a, i) => ({ rotulo: String(i + 1).padStart(2, "0"), ...a }));
}

function embaralhar<T>(v: T[], aleatorio: (n: number) => number): void {
  for (let i = v.length - 1; i > 0; i--) {
    const j = aleatorio(i + 1);
    [v[i], v[j]] = [v[j]!, v[i]!];
  }
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Página de escuta para celular: um player por amostra, "sim/não" e download das respostas. */
export function paginaTesteEmenda(idTeste: string, amostras: { rotulo: string; arquivo: string }[]): string {
  const itens = amostras
    .map(
      (a) => `<section><h2>Amostra ${a.rotulo}</h2><audio controls preload="none" src="${esc(a.arquivo)}"></audio>
<fieldset><legend>Ouviu algum corte, colagem ou troca de voz?</legend>
<label><input type="radio" name="a${a.rotulo}" value="sim"> Sim</label>
<label><input type="radio" name="a${a.rotulo}" value="nao"> Não</label></fieldset></section>`,
    )
    .join("\n");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Teste de escuta</title>
<style>body{font:16px/1.4 system-ui,sans-serif;margin:0 auto;max-width:640px;padding:16px}section{border-bottom:1px solid #ddd;padding:12px 0}
audio{width:100%}fieldset{border:0;padding:8px 0 0;margin:0}label{display:inline-block;padding:10px 18px 10px 0;font-size:18px}
input[type=text]{font-size:16px;padding:8px;width:100%;box-sizing:border-box}button{font-size:18px;padding:14px;width:100%;margin-top:16px}</style></head><body>
<h1>Teste de escuta</h1>
<p>Use fone de ouvido. Ouça cada amostra <b>uma ou duas vezes</b> e responda: deu para perceber algum corte, colagem ou troca de voz? Não há resposta certa; responda pelo que ouviu.</p>
<label for="ouvinte">Seu apelido (só para separar as respostas):</label><input id="ouvinte" type="text" autocomplete="off">
${itens}
<button id="baixar">Baixar minhas respostas</button>
<p id="falta"></p>
<script>
const rotulos=${JSON.stringify(amostras.map((a) => a.rotulo))};
document.getElementById("baixar").onclick=()=>{
  const respostas={};const faltam=[];
  for(const r of rotulos){const m=document.querySelector('input[name="a'+r+'"]:checked');if(m)respostas[r]=m.value;else faltam.push(r);}
  if(faltam.length){document.getElementById("falta").textContent="Faltam: "+faltam.join(", ");return;}
  const ouvinte=(document.getElementById("ouvinte").value||"anonimo").trim().replace(/[^\\w-]+/g,"-");
  const blob=new Blob([JSON.stringify({teste:${JSON.stringify(idTeste)},ouvinte,respostas},null,2)],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="respostas-"+ouvinte+".json";a.click();
};
</script></body></html>
`;
}

export interface RespostasOuvinte {
  teste: string;
  ouvinte: string;
  respostas: Record<string, "sim" | "nao">;
}

export interface Apuracao {
  ouvintes: number;
  porTipo: Record<TipoEmenda, { respostas: number; perceberam: number; taxa: number }>;
  porTrechoClone: Record<string, { respostas: number; perceberam: number; taxa: number }>;
  veredito: { passou: boolean; motivos: string[] };
}

/** Critérios sugeridos (o dono pode ajustar): ver docs/teste-cego-voz/README.md. */
export const CRITERIOS_EMENDA = {
  minimoOuvintes: 5,
  /** O clone pode ser percebido no máximo isto acima do premium encaixado (pontos percentuais). */
  margemSobrePremium: 0.1,
  /** Teto absoluto de percepção nas amostras com clone. */
  tetoClone: 0.3,
};

export function apurar(gabarito: AmostraEmenda[], todas: RespostasOuvinte[], idTeste: string): Apuracao {
  const validas = todas.filter((r) => r.teste === idTeste);
  const zero = () => ({ respostas: 0, perceberam: 0, taxa: 0 });
  const porTipo = Object.fromEntries(TIPOS_EMENDA.map((t) => [t, zero()])) as Apuracao["porTipo"];
  const porTrechoClone: Apuracao["porTrechoClone"] = {};
  for (const r of validas) {
    for (const a of gabarito) {
      const resp = r.respostas[a.rotulo];
      if (!resp) continue;
      const alvo = porTipo[a.tipo];
      alvo.respostas++;
      if (resp === "sim") alvo.perceberam++;
      if (a.tipo === "clone") {
        const t = (porTrechoClone[a.trecho] ??= zero());
        t.respostas++;
        if (resp === "sim") t.perceberam++;
      }
    }
  }
  for (const x of [...Object.values(porTipo), ...Object.values(porTrechoClone)]) x.taxa = x.respostas ? x.perceberam / x.respostas : 0;

  const c = CRITERIOS_EMENDA;
  const motivos: string[] = [];
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  if (validas.length < c.minimoOuvintes) motivos.push(`poucos ouvintes (${validas.length}; mínimo ${c.minimoOuvintes})`);
  if (porTipo.clone.taxa > porTipo.premium.taxa + c.margemSobrePremium)
    motivos.push(`o clone foi percebido em ${pct(porTipo.clone.taxa)}, contra ${pct(porTipo.premium.taxa)} do premium encaixado: a VOZ clonada denuncia a emenda`);
  if (porTipo.clone.taxa > c.tetoClone) motivos.push(`percepção do clone (${pct(porTipo.clone.taxa)}) acima do teto de ${pct(c.tetoClone)}`);
  if (porTipo.premium.taxa > porTipo.continua.taxa + c.margemSobrePremium)
    motivos.push(`até o premium encaixado foi percebido (${pct(porTipo.premium.taxa)} contra ${pct(porTipo.continua.taxa)} da tomada contínua): ajustar a MONTAGEM (pausas, fades, trilha)`);
  return { ouvintes: validas.length, porTipo, porTrechoClone, veredito: { passou: motivos.length === 0, motivos } };
}
