/**
 * Mapa de slots de um roteiro: onde, na narração mestre, entram as frases
 * personalizadas (ver docs/ENTENDIMENTO.md, §4 "Como o slot do nome funciona").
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

export interface MapaSlots {
  roteiro: string;
  /** Duração total do master, em milissegundos. */
  duracaoMs: number;
  slots: Slot[];
}

/** Aceleração máxima aplicada a um clipe longo antes de recorrer ao fallback. */
export const ACELERACAO_MAX_SLOT = 1.15;
