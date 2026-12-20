/**
 * Render de um pedido (docs/ENTENDIMENTO.md, §4, etapa B, passos 3–8).
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chaveDoNome, conferirVoz, textoDoSlot, vozesDoRoteiro, type CampoSlot, type Roteiro } from "@noel/core";
import { ffmpeg, sondar } from "../ffmpeg";
import type { Storage } from "../storage";
import { resolverFrase, type ProvedorTTS, type TravaFrase } from "../tts";
import { finalizarClipe, normalizarClipe } from "./clipe";
import { argsMix, planejarEncaixe } from "./plano";

export interface PedidoRender {
  /** Nome já validado e normalizado (exibição), ex.: "Maria Eduarda". */
  nome: string;
  presenteador?: string;
  /** Caminho de destino no storage, ex.: pedidos/<id>/video.mp4 */
  destino: string;
  /**
   * D-007, último recurso: vídeo só com as frases genéricas do roteiro, sem nenhum nome.
   * Não depende do modelo de nomes (as frases genéricas estão no banco de áudios).
   */
  generico?: boolean;
}

/**
 * D-007: o nome gerado não cabe no slot, nem acelerado. Tentar de novo daria o mesmo resultado
 * (o áudio já está no cache): o pedido vai direto para "erro" e entra na escada de resgate.
 * Antes da D-007, o slot usava a frase genérica em silêncio.
 */
export class ErroNomeNaoCabe extends Error {
  readonly definitivo = true;
  constructor(readonly slotId: string, readonly duracaoMs: number, readonly duracaoMaxMs: number) {
    super(`slot ${slotId}: o nome gerado (${duracaoMs} ms) não cabe em ${duracaoMaxMs} ms nem acelerado — resgate (D-007)`);
    this.name = "ErroNomeNaoCabe";
  }
}

export interface RelatorioSlot {
  slotId: string;
  texto: string;
  deCache: boolean;
  vozHash: string;
  fallback: boolean;
  atempo: number;
}

export interface ResultadoRender {
  caminho: string;
  duracaoMs: number;
  tempoMs: number;
  slots: RelatorioSlot[];
}

/** Tolerância entre a duração do vídeo final e a do master. */
const TOLERANCIA_MS = 100;

/** Avisado a cada frase gerada sob demanda (o worker registra na tabela tts_cache). */
export type AoGerarFrase = (r: { caminho: string; vozHash: string; roteiroVersao: string; slotId: string; campo: CampoSlot; nomeChave: string | null; texto: string }) => Promise<void>;

export async function renderizarPedido(
  pedido: PedidoRender,
  roteiro: Roteiro,
  deps: { storage: Storage; tts: ProvedorTTS; aoGerar?: AoGerarFrase; trava?: TravaFrase },
): Promise<ResultadoRender> {
  // D-003: uma voz por vídeo. Nunca gerar com um TTS que não seja a voz do roteiro.
  const erroVoz = conferirVoz(roteiro, deps.tts.vozHash);
  if (erroVoz) throw new Error(erroVoz);
  const vozes = vozesDoRoteiro(roteiro);
  const t0 = performance.now();
  const pasta = await mkdtemp(join(tmpdir(), "noel-render-"));
  try {
    const { storage, tts } = deps;
    const local = (c: string) => storage.paraLocal(c, pasta);
    const [master, narracao, trilha, efeitos] = await Promise.all([
      local(roteiro.master), local(roteiro.audio.narracaoMestre), local(roteiro.audio.trilha), local(roteiro.audio.efeitos),
    ]);

    const valores: Partial<Record<CampoSlot, string>> = pedido.generico ? {} : { nome: pedido.nome, presenteador: pedido.presenteador };
    const relatorio: RelatorioSlot[] = [];
    const clipes: { arquivo: string; inicioMs: number }[] = [];

    for (const slot of roteiro.slots) {
      const { texto, fallback } = textoDoSlot(slot, valores);
      // Cache miss (nome novo, D-006): gera aqui mesmo, uma vez só (trava entre instâncias).
      const frase = await resolverFrase(tts, storage, { roteiro: roteiro.roteiro, slotId: slot.id, texto }, pasta, vozes, { trava: deps.trava });
      if (!frase.deCache && deps.aoGerar) {
        const valor = fallback ? null : valores[slot.campo];
        await deps.aoGerar({
          caminho: frase.caminho, vozHash: frase.vozHash, roteiroVersao: roteiro.roteiro, slotId: slot.id,
          campo: slot.campo, nomeChave: valor ? chaveDoNome(valor) : null, texto,
        }).catch(() => {}); // o índice do cache nunca derruba um render
      }
      const norm = await normalizarClipe(frase.arquivo, roteiro.audio.loudnessAlvoLufs, pasta, slot.id, roteiro.audio.cadeiaVoz);
      const plano = planejarEncaixe(norm.duracaoMs, slot);
      if (plano.acao === "fallback") {
        if (fallback) throw new Error(`slot ${slot.id}: nem o fallback "${texto}" cabe em ${slot.duracaoMaxMs} ms — ajustar o roteiro`);
        throw new ErroNomeNaoCabe(slot.id, norm.duracaoMs, slot.duracaoMaxMs);
      }
      const arquivo = await finalizarClipe(norm.arquivo, plano.atempo, plano.duracaoFinalMs, pasta, slot.id);
      clipes.push({ arquivo, inicioMs: slot.inicioMs + plano.deslocamentoMs });
      relatorio.push({ slotId: slot.id, texto, deCache: frase.deCache, vozHash: frase.vozHash, fallback, atempo: plano.atempo });
    }

    const saida = join(pasta, "video.mp4");
    await ffmpeg(argsMix({ master, narracao, trilha, efeitos, clipes, saida }));

    // Conferência da saída (passo 7)
    const [info, infoMaster] = await Promise.all([sondar(saida), sondar(master)]);
    if (info.video?.codec !== "h264" || info.audio?.codec !== "aac") throw new Error(`saída inválida: ${JSON.stringify(info)}`);
    if (Math.abs(info.duracaoMs - infoMaster.duracaoMs) > TOLERANCIA_MS) {
      throw new Error(`duração ${info.duracaoMs} ms difere do master (${infoMaster.duracaoMs} ms)`);
    }

    await storage.salvar(saida, pedido.destino);
    return { caminho: pedido.destino, duracaoMs: info.duracaoMs, tempoMs: Math.round(performance.now() - t0), slots: relatorio };
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
}
