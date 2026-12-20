/**
 * Regras do nome da criança e de quem presenteia (docs/ENTENDIMENTO.md, §5).
 * A MESMA função roda no formulário (web) e no worker: a tela nunca aceita
 * um nome que o render recusaria.
 */
import { contemTermoBloqueado } from "./bloqueio";

export const NOME_MAX_CARACTERES = 20;
export const NOME_MAX_PALAVRAS = 2;
export const PRESENTEADOR_MAX_CARACTERES = 25;
export const PRESENTEADOR_MAX_PALAVRAS = 3;

export interface NomeNormalizado {
  /** Como aparece na tela, no e-mail e no texto enviado ao TTS: "Maria Eduarda". */
  exibicao: string;
  /** Chave do cache de TTS: minúsculas, NFC, acentos preservados. */
  chave: string;
}

export type MotivoNomeInvalido = "vazio" | "longo" | "palavras" | "caracteres" | "bloqueado";

export type ResultadoNome =
  | { ok: true; nome: NomeNormalizado }
  | { ok: false; motivo: MotivoNomeInvalido };

/** Mensagens prontas para a tela (mobile: curtas). */
export const MENSAGEM_NOME: Record<MotivoNomeInvalido, string> = {
  vazio: "Escreva o primeiro nome da criança.",
  longo: "Esse nome ficou longo demais. Use só o primeiro nome.",
  palavras: "Use só o primeiro nome (no máximo dois, como “Maria Eduarda”).",
  caracteres: "Use só letras (acentos, hífen e apóstrofo valem).",
  bloqueado: "Não conseguimos usar esse nome. Confira se está escrito certo.",
};

const CONECTORES = new Set(["de", "da", "do", "das", "dos", "e"]);
// Letras (com acento), hífen e apóstrofo dentro de cada palavra.
const PALAVRA_VALIDA = /^\p{L}+(?:['-]\p{L}+)*$/u;
const REPETICAO_ABUSIVA = /(\p{L})\1{3,}/iu; // "Aaaaana"

function capitalizar(palavra: string): string {
  if (CONECTORES.has(palavra.toLocaleLowerCase("pt-BR"))) return palavra.toLocaleLowerCase("pt-BR");
  // Capitaliza cada parte separada por hífen ou apóstrofo: "ana-júlia" → "Ana-Júlia"
  return palavra
    .toLocaleLowerCase("pt-BR")
    .replace(/(^|['-])(\p{L})/gu, (_m, sep: string, letra: string) => sep + letra.toLocaleUpperCase("pt-BR"));
}

/** Chave do cache de um nome já normalizado: minúsculas, NFC, acentos preservados. */
export function chaveDoNome(exibicao: string): string {
  return exibicao.normalize("NFC").toLocaleLowerCase("pt-BR");
}

interface Limites {
  maxCaracteres: number;
  maxPalavras: number;
}

function validar(entrada: string, limites: Limites): ResultadoNome {
  const limpo = (entrada ?? "")
    .normalize("NFC")
    .replace(/[’`´]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

  if (limpo.length === 0) return { ok: false, motivo: "vazio" };

  const palavras = limpo.split(" ");
  if (!palavras.every((p) => PALAVRA_VALIDA.test(p))) return { ok: false, motivo: "caracteres" };
  if (REPETICAO_ABUSIVA.test(limpo)) return { ok: false, motivo: "caracteres" };
  if ([...limpo.replace(/[ '-]/g, "")].length < 2) return { ok: false, motivo: "vazio" };
  if (palavras.length > limites.maxPalavras) return { ok: false, motivo: "palavras" };
  if ([...limpo].length > limites.maxCaracteres) return { ok: false, motivo: "longo" };
  if (contemTermoBloqueado(palavras)) return { ok: false, motivo: "bloqueado" };

  const exibicao = palavras.map(capitalizar).join(" ");
  return { ok: true, nome: { exibicao, chave: chaveDoNome(exibicao) } };
}

/** Primeiro nome da criança: até 2 palavras ("Maria Eduarda"), até 20 caracteres. */
export function validarNomeCrianca(entrada: string): ResultadoNome {
  return validar(entrada, { maxCaracteres: NOME_MAX_CARACTERES, maxPalavras: NOME_MAX_PALAVRAS });
}

/** Quem presenteia (opcional): até 3 palavras ("Vovó e Vovô"), até 25 caracteres. */
export function validarPresenteador(entrada: string): ResultadoNome {
  return validar(entrada, { maxCaracteres: PRESENTEADOR_MAX_CARACTERES, maxPalavras: PRESENTEADOR_MAX_PALAVRAS });
}
