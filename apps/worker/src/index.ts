/**
 * Worker de renderização — esqueleto.
 *
 * Fluxo por pedido (docs/ENTENDIMENTO.md, §4, etapa B):
 *   1. pegar job na fila (jobs_render, FOR UPDATE SKIP LOCKED)
 *   2. normalizar o nome (@noel/core)
 *   3. resolver frases-slot no cache de TTS (gerar se faltar)
 *   4. encaixar clipes nos slots e mixar com ffmpeg (vídeo com -c:v copy)
 *   5. conferir com ffprobe, subir o MP4, marcar "pronto", enviar e-mail
 *
 * Implementação: etapas E1 (pipeline local) e E2 (TTS real + cache).
 */
import "./env";
import { STATUS_PEDIDO } from "@noel/core";

const roteiro = process.env.ROTEIRO_VERSAO ?? "v1";

console.log(
  `[worker] esqueleto pronto (roteiro ${roteiro}). Status conhecidos: ${STATUS_PEDIDO.join(", ")}`,
);
