import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { StorageDisco } from "../storage";
import { caminhoNoCache, resolverFrase, TTSFalso, type ProvedorTTS } from "./index";
import { renderizarPedido } from "../render/renderizar";
import type { Roteiro } from "@noel/core";

const chave = { roteiro: "dev", slotId: "elogio", texto: "Muito bem, Ana!" };

class TTSContado implements ProvedorTTS {
  chamadas = 0;
  private readonly base = new TTSFalso();
  constructor(readonly vozHash: string) {}
  async sintetizar(texto: string, destino: string) {
    this.chamadas++;
    await this.base.sintetizar(texto, destino);
  }
}

test("cache com várias vozes: usa a compatível declarada, ignora a não declarada", async () => {
  const raiz = await mkdtemp(join(tmpdir(), "noel-cache-"));
  try {
    const storage = new StorageDisco(raiz);
    const local = caminhoNoCache("local-1", chave);
    await mkdir(dirname(join(raiz, local)), { recursive: true });
    await writeFile(join(raiz, local), "audio-local");

    const api = new TTSContado("api-1");
    const hit = await resolverFrase(api, storage, chave, raiz, ["api-1", "local-1"]);
    assert.deepEqual([hit.deCache, hit.vozHash, api.chamadas], [true, "local-1", 0]);

    const miss = await resolverFrase(api, storage, chave, raiz, ["api-1"]);
    assert.deepEqual([miss.deCache, miss.vozHash, api.chamadas], [false, "api-1", 1]);
    assert.ok(await storage.existe(caminhoNoCache("api-1", chave)), "gerado vai para o cache da voz principal");

    const deNovo = await resolverFrase(api, storage, chave, raiz, ["api-1", "local-1"]);
    assert.deepEqual([deNovo.vozHash, api.chamadas], ["api-1", 1], "voz mestre tem preferência");
  } finally {
    await rm(raiz, { recursive: true, force: true });
  }
});

test("render recusa TTS que não é a voz do roteiro", async () => {
  const roteiro = { roteiro: "x", audio: { vozMestre: "api-1" } } as unknown as Roteiro;
  await assert.rejects(
    renderizarPedido({ nome: "Ana", destino: "x.mp4" }, roteiro, { storage: new StorageDisco(tmpdir()), tts: new TTSContado("local-1") }),
    /não é a voz mestre/,
  );
});
