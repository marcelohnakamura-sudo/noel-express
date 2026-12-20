/**
 * Narração segmentada (D-004): a narração premium é gerada FORA do sistema
 * (Magnific/ElevenLabs), um arquivo por fala, e montada aqui na narração mestre.
 * O JSON fica em assets/roteiro-<versão>/narracao.json.
 *
 * A sequência define a ordem: falas, pausas e as janelas dos slots. A posição de
 * cada slot na narração mestre sai da montagem; ninguém mede à mão.
 */

export interface FalaNarracao {
  tipo: "fala";
  /** Também é o nome do arquivo entregue: "<id>.wav" (ou .mp3). Ex.: "030-chamado-duendes". */
  id: string;
  /** Cena do roteiro em que a fala acontece. */
  cena: string;
  /** Texto a gerar, com marcações de interpretação entre colchetes ([laughs], [whispers]). */
  texto: string;
  /** Fala limpa, sem efeito nem risada: serve de referência para a clonagem local dos nomes. */
  referencia?: boolean;
  /** Fala com lábios visíveis (Seedance): o vídeo é sincronizado a ESTE áudio. */
  labios?: boolean;
  /** Fixa o início da fala na narração (ms). Sem valor: começa logo após o item anterior. */
  inicioMs?: number | null;
  nota?: string;
}

export interface PausaNarracao {
  tipo: "pausa";
  ms: number;
  nota?: string;
}

export interface SlotNarracao {
  tipo: "slot";
  /** id do slot no roteiro.json. */
  slot: string;
  /** Tamanho da janela de silêncio (vira o duracaoMaxMs do slot). */
  janelaMs: number;
  nota?: string;
}

export type ItemNarracao = FalaNarracao | PausaNarracao | SlotNarracao;

/** Um trecho da narração usado no teste cego de emenda: fala antes, slot, fala depois. */
export interface TrechoTesteEmenda {
  id: string;
  antes: string;
  slot: string;
  depois: string;
}

export interface Narracao {
  roteiro: string;
  status: "rascunho" | "aprovado";
  /** Registro da voz e dos parâmetros usados no Magnific (preenchido por quem gerou). */
  voz: {
    plataforma: string;
    modelo: string | null;
    voz: string | null;
    stability: number | null;
    similarityBoost: number | null;
    useSpeakerBoost: boolean | null;
    speed: number | null;
  };
  sequencia: ItemNarracao[];
  testeEmenda: {
    nomes: string[];
    trechos: TrechoTesteEmenda[];
  };
}

const ID_FALA = /^[0-9]{3}-[a-z0-9-]+$/;

/** Problemas estruturais da narração (vazio = ok). `slotsDoRoteiro`: ids dos slots do roteiro.json. */
export function problemasDaNarracao(n: Narracao, slotsDoRoteiro: string[]): string[] {
  const p: string[] = [];
  const falas = new Set<string>();
  const slotsVistos = new Map<string, number>();
  let referencias = 0;
  let anterior = "";
  for (const item of n.sequencia ?? []) {
    if (item.tipo === "fala") {
      if (!ID_FALA.test(item.id)) p.push(`fala "${item.id}": id deve ser "NNN-nome-em-minusculas"`);
      if (falas.has(item.id)) p.push(`fala ${item.id}: id repetido`);
      if (anterior && item.id <= anterior) p.push(`fala ${item.id}: fora de ordem (os ids seguem a sequência)`);
      anterior = item.id;
      falas.add(item.id);
      if (!item.texto?.trim()) p.push(`fala ${item.id}: sem texto`);
      if (item.referencia) referencias++;
    } else if (item.tipo === "pausa") {
      if (!(item.ms >= 0)) p.push("pausa com ms inválido");
    } else if (item.tipo === "slot") {
      if (!slotsDoRoteiro.includes(item.slot)) p.push(`slot ${item.slot}: não existe no roteiro`);
      if (!(item.janelaMs > 0)) p.push(`slot ${item.slot}: janelaMs inválida`);
      slotsVistos.set(item.slot, (slotsVistos.get(item.slot) ?? 0) + 1);
    } else {
      p.push(`item de tipo desconhecido: ${JSON.stringify(item)}`);
    }
  }
  for (const s of slotsDoRoteiro) {
    const vezes = slotsVistos.get(s) ?? 0;
    if (vezes !== 1) p.push(`slot ${s}: aparece ${vezes} vez(es) na sequência (precisa ser 1)`);
  }
  if (referencias === 0) p.push("nenhuma fala marcada como referência (a clonagem local precisa de ao menos uma)");
  for (const t of n.testeEmenda?.trechos ?? []) {
    if (!falas.has(t.antes)) p.push(`testeEmenda ${t.id}: fala "${t.antes}" não existe`);
    if (!falas.has(t.depois)) p.push(`testeEmenda ${t.id}: fala "${t.depois}" não existe`);
    if (!slotsDoRoteiro.includes(t.slot)) p.push(`testeEmenda ${t.id}: slot "${t.slot}" não existe`);
  }
  return p;
}

/** Marcadores ainda por preencher no texto (ex.: "{contagem}"): impedem gerar a narração. */
export function pendenciasDoTexto(n: Narracao): string[] {
  return n.sequencia
    .filter((i): i is FalaNarracao => i.tipo === "fala" && /\{[a-z]+\}/.test(i.texto))
    .map((f) => `fala ${f.id}: preencher ${f.texto.match(/\{[a-z]+\}/g)!.join(", ")}`);
}

export interface PlanoNarracao {
  falas: { id: string; inicioMs: number; fimMs: number }[];
  slots: { id: string; inicioMs: number; duracaoMaxMs: number }[];
  totalMs: number;
  problemas: string[];
}

/**
 * Posiciona cada item da sequência, dadas as durações reais (ms) das falas já tratadas.
 * Falas com `inicioMs` fixo esperam até lá (o silêncio vira pausa) e acusam sobreposição.
 */
export function planejarNarracao(sequencia: ItemNarracao[], duracaoDaFala: (id: string) => number): PlanoNarracao {
  const plano: PlanoNarracao = { falas: [], slots: [], totalMs: 0, problemas: [] };
  let cursor = 0;
  for (const item of sequencia) {
    if (item.tipo === "pausa") cursor += item.ms;
    else if (item.tipo === "slot") {
      plano.slots.push({ id: item.slot, inicioMs: Math.round(cursor), duracaoMaxMs: item.janelaMs });
      cursor += item.janelaMs;
    } else {
      const fixo = item.inicioMs;
      if (typeof fixo === "number") {
        if (fixo < cursor) plano.problemas.push(`fala ${item.id}: fixada em ${fixo} ms, mas o item anterior termina em ${Math.round(cursor)} ms`);
        else cursor = fixo;
      }
      const dur = duracaoDaFala(item.id);
      plano.falas.push({ id: item.id, inicioMs: Math.round(cursor), fimMs: Math.round(cursor + dur) });
      cursor += dur;
    }
  }
  plano.totalMs = Math.round(cursor);
  return plano;
}

/** Falas marcadas como referência para a clonagem local, na ordem da sequência. */
export function falasDeReferencia(n: Pick<Narracao, "sequencia">): FalaNarracao[] {
  return n.sequencia.filter((i): i is FalaNarracao => i.tipo === "fala" && !!i.referencia);
}

/** Nome do arquivo de controle do teste de emenda (gerado inteiro no Magnific). */
export function arquivoControle(tipo: "frase" | "continua", trecho: string, nome: string): string {
  const slug = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `controle-${tipo}-${trecho}-${slug}`;
}
