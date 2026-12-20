/**
 * Caminho de cache miss (D-006): nome novo gerado no próprio worker, uma vez só, com o mesmo
 * TTSLocal do banco de nomes. Modelo SIMULADO (scripts/tts-local/tts_local.py --motor simulado):
 * nada de modelo real, rede ou custo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StorageDisco } from "../storage";
import { caminhoNoCache, criarTTSComStorage, resolverFrase, TTSFalso, type ProvedorTTS, type TravaFrase } from "./index";
import { TTSLocal } from "./provedores/local";

class TTSLento implements ProvedorTTS {
  chamadas = 0;
  private readonly base = new TTSFalso();
  constructor(readonly vozHash = "local-teste") {}
  async sintetizar(texto: string, destino: string) {
    this.chamadas++;
    await new Promise((r) => setTimeout(r, 150)); // gerar demora: dá tempo de chegar outro pedido
    await this.base.sintetizar(texto, destino);
  }
}

/** Trava em memória com o mesmo contrato da travaPostgres (entre "instâncias"). */
function travaMemoria(): TravaFrase & { esperas: number } {
  const filas = new Map<string, Promise<unknown>>();
  const t = (async <T>(chave: string, fn: () => Promise<T>): Promise<T> => {
    const antes = filas.get(chave) ?? Promise.resolve();
    if (filas.has(chave)) t.esperas++;
    const vez = antes.then(fn, fn);
    filas.set(chave, vez.catch(() => {}));
    return vez;
  }) as TravaFrase & { esperas: number };
  t.esperas = 0;
  return t;
}

async function comPasta<T>(fn: (raiz: string) => Promise<T>) {
  const raiz = await mkdtemp(join(tmpdir(), "noel-miss-"));
  try {
    return await fn(raiz);
  } finally {
    await rm(raiz, { recursive: true, force: true });
  }
}

const chave = { roteiro: "v1", slotId: "elogio-meio", texto: "Muito bem, Thalyta!" };

test("dois pedidos simultâneos com o mesmo nome novo, no mesmo processo: gera uma vez", () =>
  comPasta(async (raiz) => {
    const storage = new StorageDisco(raiz);
    const tts = new TTSLento();
    const [a, b] = await Promise.all([
      resolverFrase(tts, storage, chave, raiz),
      resolverFrase(tts, storage, chave, raiz),
    ]);
    assert.equal(tts.chamadas, 1);
    assert.equal(a.caminho, b.caminho);
    assert.ok(await storage.existe(caminhoNoCache(tts.vozHash, chave)));
    const depois = await resolverFrase(tts, storage, chave, raiz);
    assert.deepEqual([depois.deCache, tts.chamadas], [true, 1], "reaproveitado para sempre");
  }));

test("duas instâncias (processos diferentes) com o mesmo nome novo: a trava faz gerar uma vez", () =>
  comPasta(async (raiz) => {
    const storage = new StorageDisco(raiz);
    const trava = travaMemoria();
    // Cada "instância" tem seu próprio provedor (e não compartilha memória com a outra).
    const instancia1 = new TTSLento();
    const instancia2 = new TTSLento();
    await mkdir(join(raiz, "t1"));
    await mkdir(join(raiz, "t2"));
    const [a, b] = await Promise.all([
      resolverFrase(instancia1, storage, chave, join(raiz, "t1"), undefined, { trava }),
      resolverFrase(instancia2, storage, chave, join(raiz, "t2"), undefined, { trava }),
    ]);
    assert.equal(instancia1.chamadas + instancia2.chamadas, 1, "só uma instância gerou");
    assert.equal(trava.esperas, 1, "a outra esperou a trava");
    assert.deepEqual([a.deCache, b.deCache].sort(), [false, true]);
  }));

test("falha na geração não grava nada no cache e a próxima tentativa gera de novo", () =>
  comPasta(async (raiz) => {
    const storage = new StorageDisco(raiz);
    let falhar = true;
    const tts: ProvedorTTS = {
      vozHash: "local-teste",
      async sintetizar(texto, destino) {
        if (falhar) throw new Error("modelo caiu");
        await new TTSFalso().sintetizar(texto, destino);
      },
    };
    await assert.rejects(resolverFrase(tts, storage, chave, raiz), /modelo caiu/);
    assert.equal(await storage.existe(caminhoNoCache("local-teste", chave)), false);
    falhar = false;
    const r = await resolverFrase(tts, storage, chave, raiz);
    assert.equal(r.deCache, false);
  }));

async function referencia(raiz: string) {
  const ref = join(raiz, "referencia-voz.wav");
  await writeFile(ref, "referencia de teste");
  return ref;
}

test("TTSLocal persistente: um processo para várias frases; falha de uma não derruba as outras", () =>
  comPasta(async (raiz) => {
    const tts = new TTSLocal({ TTS_LOCAL_MOTOR: "simulado", TTS_LOCAL_REFERENCIA: await referencia(raiz), TTS_LOCAL_PERSISTENTE: "1" });
    try {
      await tts.sintetizar("Ana!", join(raiz, "a.wav"));
      const pid = tts.pidPersistente;
      assert.ok(pid);
      await tts.sintetizar("Feliz Natal, Ana!", join(raiz, "b.wav"));
      assert.equal(tts.pidPersistente, pid, "mesmo processo: o modelo não recarrega");
      await assert.rejects(tts.sintetizar("FALHA", join(raiz, "c.wav")), /falha simulada/);
      await tts.sintetizar("Muito bem, Ana!", join(raiz, "d.wav"));
      assert.equal(tts.pidPersistente, pid, "erro de uma frase não derruba o processo");
      assert.ok((await stat(join(raiz, "d.wav"))).size > 1000);
    } finally {
      tts.encerrar();
    }
  }));

test("TTSLocal persistente: frase travada passa do tempo-limite, processo é derrubado e volta na próxima", () =>
  comPasta(async (raiz) => {
    const tts = new TTSLocal({
      TTS_LOCAL_MOTOR: "simulado", TTS_LOCAL_REFERENCIA: await referencia(raiz), TTS_LOCAL_PERSISTENTE: "1", TTS_LOCAL_TEMPO_LIMITE_MS: "1500",
    });
    try {
      await tts.sintetizar("Ana!", join(raiz, "a.wav"));
      const pid = tts.pidPersistente;
      await assert.rejects(tts.sintetizar("TRAVA", join(raiz, "b.wav")), /derrubado/);
      await tts.sintetizar("Ana de novo!", join(raiz, "c.wav"));
      assert.notEqual(tts.pidPersistente, pid, "subiu um processo novo");
    } finally {
      tts.encerrar();
    }
  }));

test("mesmo vozHash no banco (Mac) e na produção (referência vinda do Storage)", () =>
  comPasta(async (raiz) => {
    const storage = new StorageDisco(raiz);
    const conteudo = "a mesma referência de voz";
    await writeFile(join(raiz, "ref-mac.wav"), conteudo);
    await storage.salvar(join(raiz, "ref-mac.wav"), "roteiros/v1/audio/referencia-voz.wav");
    const base = { TTS_PROVEDOR: "local", TTS_LOCAL_MOTOR: "simulado" };
    const mac = new TTSLocal({ ...base, TTS_LOCAL_REFERENCIA: join(raiz, "ref-mac.wav") });
    const producao = await criarTTSComStorage(storage, {
      ...base, TTS_LOCAL_REFERENCIA_STORAGE: "roteiros/v1/audio/referencia-voz.wav", TTS_LOCAL_PERSISTENTE: "1",
      TTS_LOCAL_PESOS: "/opt/modelos/chatterbox", TTS_LOCAL_THREADS: "4", CACHE_PASTA: join(raiz, "cache"),
    });
    assert.equal(producao.vozHash, mac.vozHash, "pesos, núcleos e modo persistente não mudam a voz");
  }));
