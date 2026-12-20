/**
 * Funções puras do encaixe e da mixagem (testadas sem ffmpeg).
 */
import { ACELERACAO_MAX_SLOT, type Slot } from "@noel/core";

/** Fade nas bordas de cada clipe, para não estalar. */
export const FADE_MS = 15;

export type Encaixe =
  | { acao: "encaixar"; atempo: number; duracaoFinalMs: number; deslocamentoMs: number }
  | { acao: "fallback" };

/** Decide como um clipe de `duracaoMs` entra na janela do slot. */
export function planejarEncaixe(duracaoMs: number, slot: Pick<Slot, "duracaoMaxMs" | "alinhamento">): Encaixe {
  let atempo = 1;
  let final = duracaoMs;
  if (duracaoMs > slot.duracaoMaxMs) {
    atempo = duracaoMs / slot.duracaoMaxMs;
    if (atempo > ACELERACAO_MAX_SLOT) return { acao: "fallback" };
    final = slot.duracaoMaxMs;
  }
  const folga = slot.duracaoMaxMs - final;
  const deslocamentoMs = slot.alinhamento === "centro" ? Math.floor(folga / 2) : 0;
  return { acao: "encaixar", atempo: Number(atempo.toFixed(4)), duracaoFinalMs: Math.round(final), deslocamentoMs };
}

export interface EntradaMix {
  master: string;
  narracao: string;
  trilha: string;
  efeitos: string;
  /** Clipes já preparados (cortados, normalizados, com fade), com o instante absoluto de entrada. */
  clipes: { arquivo: string; inicioMs: number }[];
  saida: string;
}

/**
 * Comando ffmpeg por pedido: mixa narração + trilha + efeitos + clipes dos slots
 * e junta com o vídeo do master SEM recodificar a imagem (-c:v copy).
 */
export function argsMix(e: EntradaMix): string[] {
  const entradas = [e.master, e.narracao, e.trilha, e.efeitos, ...e.clipes.map((c) => c.arquivo)];
  const filtros: string[] = [];
  const rotulos = ["[1:a]", "[2:a]", "[3:a]"];
  e.clipes.forEach((c, i) => {
    const idx = 4 + i;
    filtros.push(`[${idx}:a]adelay=${Math.round(c.inicioMs)}:all=1[s${i}]`);
    rotulos.push(`[s${i}]`);
  });
  filtros.push(`${rotulos.join("")}amix=inputs=${rotulos.length}:normalize=0:duration=first,alimiter=limit=0.95:level=false[a]`);
  return [
    ...entradas.flatMap((arq) => ["-i", arq]),
    "-filter_complex", filtros.join(";"),
    "-map", "0:v", "-map", "[a]",
    "-c:v", "copy",
    "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
    "-movflags", "+faststart",
    "-shortest",
    e.saida,
  ];
}
