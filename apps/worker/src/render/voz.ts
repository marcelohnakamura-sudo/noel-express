/**
 * Tratamento de voz COMPARTILHADO (D-004): o mesmo filtro é aplicado nos segmentos da
 * narração premium (narracao:montar) e nas frases-slot dos nomes (render, teste-emenda).
 * Se um lado mudar e o outro não, a emenda aparece. Por isso existe uma função só.
 */
export const CORTE_SILENCIO = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02";

/**
 * Corta silêncio das pontas → (cadeia de voz do roteiro) → loudnorm no alvo → 48 kHz.
 * O aresample ANTES do loudnorm evita um travamento do ffmpeg 6.1 visto com
 * "areverse → loudnorm → aresample" em áudio de 24 kHz; o de depois traz de volta a
 * 48 kHz (o loudnorm dinâmico sai a 192 kHz).
 */
export function filtroVoz(alvoLufs: number, cadeia?: string): string {
  return [
    CORTE_SILENCIO, "areverse", CORTE_SILENCIO, "areverse",
    "aresample=48000",
    ...(cadeia?.trim() ? [cadeia.trim()] : []),
    `loudnorm=I=${alvoLufs}:TP=-1.5:LRA=11`,
    "aresample=48000",
  ].join(",");
}
