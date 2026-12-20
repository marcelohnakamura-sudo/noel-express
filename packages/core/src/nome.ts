/**
 * Regras do nome da criança (ver docs/ENTENDIMENTO.md, §5).
 * A implementação completa, com testes, é a etapa E1 do plano.
 */
export const NOME_MAX_CARACTERES = 20;
export const NOME_MAX_PALAVRAS = 2;

export interface NomeNormalizado {
  /** Como aparece na tela e no e-mail: "Maria Eduarda". */
  exibicao: string;
  /** Chave do cache de TTS: minúsculas, NFC, acentos preservados. */
  chave: string;
}

export type ResultadoNome =
  | { ok: true; nome: NomeNormalizado }
  | { ok: false; motivo: "vazio" | "longo" | "caracteres" | "bloqueado" };
