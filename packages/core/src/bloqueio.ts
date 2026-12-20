/**
 * Lista de bloqueio: impede que o Papai Noel diga ofensas num vídeo vendido.
 * Compara PALAVRAS INTEIRAS, sem acento e em minúsculas — nunca trechos —
 * para não barrar nomes legítimos (ex.: "Cuca", "Paula", "Rolando").
 * Ampliar pelo painel/PR conforme aparecerem tentativas reais.
 */
const TERMOS = [
  "arrombado", "arrombada", "babaca", "bosta", "buceta", "burro", "burra", "cacete", "caralho",
  "corno", "corna", "cu", "cuzao", "desgraca", "desgracado", "desgracada", "escroto", "escrota",
  "foda", "fodase", "fdp", "hitler", "idiota", "imbecil", "merda", "nazista", "otario", "otaria",
  "piroca", "porra", "puta", "puto", "rola", "safado", "safada", "vadia", "vagabundo", "vagabunda",
  "viado", "xota", "xoxota",
];

const BLOQUEADOS = new Set(TERMOS);

export function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function contemTermoBloqueado(palavras: string[]): boolean {
  const partes = palavras.flatMap((p) => semAcento(p).split(/['-]/));
  if (partes.some((p) => BLOQUEADOS.has(p))) return true;
  // Palavras coladas ("fodase", "filhodaputa")
  return BLOQUEADOS.has(partes.join(""));
}
