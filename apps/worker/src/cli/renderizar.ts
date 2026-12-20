/**
 * Renderiza um vídeo direto, sem fila nem banco (teste local).
 * Uso: pnpm --filter @noel/worker renderizar --nome "Maria Eduarda" [--presenteador "Vovó"] [--roteiro dev]
 */
import "../env";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { MENSAGEM_NOME, validarNomeCrianca, validarPresenteador } from "@noel/core";
import { renderizarPedido } from "../render/renderizar";
import { carregarRoteiro } from "../roteiro";
import { criarStorage, StorageDisco } from "../storage";
import { criarTTS } from "../tts";

const { values } = parseArgs({
  options: {
    nome: { type: "string" },
    presenteador: { type: "string" },
    roteiro: { type: "string", default: process.env.ROTEIRO_VERSAO ?? "dev" },
  },
});

const nome = validarNomeCrianca(values.nome ?? "");
if (!nome.ok) {
  console.error(`Nome recusado (${nome.motivo}): ${MENSAGEM_NOME[nome.motivo]}`);
  process.exit(2);
}
let presenteador: string | undefined;
if (values.presenteador) {
  const p = validarPresenteador(values.presenteador);
  if (!p.ok) {
    console.error(`Presenteador recusado (${p.motivo})`);
    process.exit(2);
  }
  presenteador = p.nome.exibicao;
}

const storage = criarStorage();
const roteiro = await carregarRoteiro(values.roteiro!);
const destino = `pedidos/cli-${Date.now()}/video.mp4`;
const r = await renderizarPedido({ nome: nome.nome.exibicao, presenteador, destino }, roteiro, { storage, tts: await criarTTS() });

console.log(JSON.stringify(r, null, 2));
if (storage instanceof StorageDisco) console.log(`arquivo: ${join(storage.raiz, r.caminho)}`);
