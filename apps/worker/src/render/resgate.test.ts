/**
 * D-007 no render: nome longo demais vira falha (sem entrega silenciosa) e o vídeo genérico
 * não usa nenhum nome. Usa o roteiro dev e os assets provisórios (.render/storage, gerados por
 * `pnpm --filter @noel/worker assets:provisorios`); sem eles, o teste é pulado.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { carregarRoteiro } from "../roteiro";
import { raizDoRepo, StorageDisco } from "../storage";
import { TTSFalso } from "../tts";
import { ErroNomeNaoCabe, renderizarPedido } from "./renderizar";

const assets = join(raizDoRepo(), ".render/storage/roteiros/dev");
const temAssets = await stat(join(assets, "master.mp4")).then(() => true, () => false);

/** TTS falso que anota o que foi pedido. */
class TTSAnotado extends TTSFalso {
  textos: string[] = [];
  override async sintetizar(texto: string, destino: string) {
    this.textos.push(texto);
    await super.sintetizar(texto, destino);
  }
}

async function ambiente() {
  const pasta = await mkdtemp(join(tmpdir(), "noel-resgate-"));
  await cp(assets, join(pasta, "roteiros/dev"), { recursive: true });
  return { pasta, storage: new StorageDisco(pasta), roteiro: await carregarRoteiro("dev") };
}

test("nome longo demais para o slot é falha definitiva (D-007), não entrega sem o nome", { skip: !temAssets && "assets dev ausentes" }, async () => {
  const { pasta, storage, roteiro } = await ambiente();
  try {
    const tts = new TTSAnotado();
    const nome = "Maximiliano Bartolomeu Florentino Aparecido";
    await assert.rejects(
      renderizarPedido({ nome, destino: "pedidos/x/video.mp4" }, roteiro, { storage, tts }),
      (e: unknown) => e instanceof ErroNomeNaoCabe && e.definitivo && e.slotId === "chamado-nome",
    );
    assert.equal(tts.textos.some((t) => t.includes("meu ajudante")), false, "não troca pelo genérico em silêncio");
    assert.equal(await stat(join(pasta, "pedidos/x/video.mp4")).then(() => true, () => false), false, "nada entregue");
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});

test("vídeo genérico (D-007) usa só as frases genéricas, sem nenhum nome", { skip: !temAssets && "assets dev ausentes" }, async () => {
  const { pasta, storage, roteiro } = await ambiente();
  try {
    const tts = new TTSAnotado();
    const r = await renderizarPedido(
      { nome: "Maximiliano Bartolomeu Florentino Aparecido", presenteador: "Vovó Cida", destino: "pedidos/g/video.mp4", generico: true },
      roteiro,
      { storage, tts },
    );
    assert.deepEqual(r.slots.map((s) => s.texto), roteiro.slots.map((s) => s.fallback));
    assert.ok(r.slots.every((s) => s.fallback));
    assert.equal(tts.textos.some((t) => /Maximiliano|Cida/.test(t)), false);
    assert.ok((await stat(join(pasta, "pedidos/g/video.mp4"))).size > 0);
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});
