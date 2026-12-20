/**
 * Manifesto de um roteiro e mapa de slots: onde, na narração mestre, entram
 * as frases personalizadas (docs/ENTENDIMENTO.md, §4).
 * O JSON fica em assets/roteiro-<versão>/roteiro.json.
 */
export type CampoSlot = "nome" | "presenteador";

export interface Slot {
  /** Identificador estável, usado na chave do cache de TTS. */
  id: string;
  /** Campo do pedido que preenche o slot. */
  campo: CampoSlot;
  /** Início da janela de silêncio na narração mestre, em milissegundos. */
  inicioMs: number;
  /** Duração máxima da janela, em milissegundos. */
  duracaoMaxMs: number;
  /** Frase falada, com marcador: "Muito bem, {nome}!" */
  modelo: string;
  /** Frase genérica, de mesma janela, usada se o clipe não couber ou o campo vier vazio. */
  fallback: string;
  /** Posição do clipe dentro da janela. */
  alinhamento: "inicio" | "centro";
}

export interface Cena {
  id: string;
  origem: "seedance" | "veo" | "stock" | "provisorio" | "a-definir";
  /** Caminho no storage. */
  arquivo: string;
  duracaoMs: number;
  presentesEscondidos: number;
  descricao: string;
}

export interface Roteiro {
  roteiro: string;
  status: "rascunho" | "provisorio" | "aprovado";
  formato: { largura: number; altura: number; fps: number };
  cenas: Cena[];
  /** Quantos presentes o Papai Noel diz que havia, no fechamento. */
  contagemFalada: number;
  audio: {
    narracaoMestre: string;
    trilha: string;
    efeitos: string;
    loudnessAlvoLufs: number;
  };
  /** Caminho do master (vídeo sem áudio) no storage. */
  master: string;
  slots: Slot[];
}

/** Aceleração máxima aplicada a um clipe longo antes de recorrer ao fallback. */
export const ACELERACAO_MAX_SLOT = 1.15;

export function duracaoTotalMs(roteiro: Pick<Roteiro, "cenas">): number {
  return roteiro.cenas.reduce((soma, c) => soma + c.duracaoMs, 0);
}

/**
 * Valida um manifesto lido de JSON. Devolve a lista de problemas (vazia = ok).
 * Campos ainda `null` (roteiro em rascunho) aparecem como problema.
 */
export function problemasDoRoteiro(r: unknown): string[] {
  const p: string[] = [];
  const x = r as Partial<Roteiro> | null;
  if (!x || typeof x !== "object") return ["manifesto não é um objeto"];
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
  if (!x.formato || !num(x.formato.largura) || !num(x.formato.altura) || !num(x.formato.fps)) p.push("formato incompleto");
  if (!Array.isArray(x.cenas) || x.cenas.length === 0) p.push("sem cenas");
  for (const c of x.cenas ?? []) {
    if (!num(c.duracaoMs) || c.duracaoMs <= 0) p.push(`cena ${c.id}: duracaoMs ausente`);
    if (!num(c.presentesEscondidos)) p.push(`cena ${c.id}: presentesEscondidos ausente`);
  }
  if (!num(x.contagemFalada)) p.push("contagemFalada ausente");
  else if (Array.isArray(x.cenas)) {
    const soma = x.cenas.reduce((s, c) => s + (c.presentesEscondidos ?? 0), 0);
    if (soma !== x.contagemFalada) p.push(`presentes escondidos (${soma}) ≠ contagem falada (${x.contagemFalada})`);
  }
  if (typeof x.master !== "string") p.push("caminho do master ausente");
  const total = Array.isArray(x.cenas) ? duracaoTotalMs(x as Roteiro) : 0;
  const ids = new Set<string>();
  for (const s of x.slots ?? []) {
    if (ids.has(s.id)) p.push(`slot ${s.id}: id repetido`);
    ids.add(s.id);
    if (!num(s.inicioMs) || !num(s.duracaoMaxMs) || s.duracaoMaxMs <= 0) p.push(`slot ${s.id}: janela incompleta`);
    else if (s.inicioMs + s.duracaoMaxMs > total) p.push(`slot ${s.id}: termina depois do fim do vídeo`);
    if (!s.modelo.includes(`{${s.campo}}`)) p.push(`slot ${s.id}: modelo sem {${s.campo}}`);
    if (s.fallback.includes("{")) p.push(`slot ${s.id}: fallback não pode ter marcador`);
  }
  return p;
}

/** Texto a falar num slot. Campo vazio → fallback (presenteador é opcional). */
export function textoDoSlot(slot: Slot, valores: Partial<Record<CampoSlot, string>>): { texto: string; fallback: boolean } {
  const valor = valores[slot.campo]?.trim();
  if (!valor) return { texto: slot.fallback, fallback: true };
  return { texto: slot.modelo.replaceAll(`{${slot.campo}}`, valor), fallback: false };
}
