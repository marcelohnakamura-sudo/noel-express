import { test } from "node:test";
import assert from "node:assert/strict";
import { conferirVoz, problemasDoRoteiro, textoDoSlot, vozesDoRoteiro, type Roteiro, type Slot } from "./slots";

const slot: Slot = {
  id: "elogio", campo: "nome", inicioMs: 1000, duracaoMaxMs: 2000,
  modelo: "Muito bem, {nome}!", fallback: "Muito bem, meu ajudante!", alinhamento: "inicio",
};

test("textoDoSlot preenche o marcador ou usa o fallback", () => {
  assert.deepEqual(textoDoSlot(slot, { nome: "Ana" }), { texto: "Muito bem, Ana!", fallback: false });
  assert.deepEqual(textoDoSlot(slot, { nome: "  " }), { texto: "Muito bem, meu ajudante!", fallback: true });
});

const base: Roteiro = {
  roteiro: "t", status: "provisorio", formato: { largura: 1280, altura: 720, fps: 30 },
  cenas: [
    { id: "a", origem: "provisorio", arquivo: "a.mp4", duracaoMs: 5000, presentesEscondidos: 2, descricao: "" },
    { id: "b", origem: "provisorio", arquivo: "b.mp4", duracaoMs: 5000, presentesEscondidos: 1, descricao: "" },
  ],
  contagemFalada: 3,
  audio: { narracaoMestre: "n.wav", trilha: "t.wav", efeitos: "e.wav", loudnessAlvoLufs: -16, vozMestre: "api-1" },
  master: "m.mp4",
  slots: [slot],
};

test("roteiro coerente não tem problemas", () => {
  assert.deepEqual(problemasDoRoteiro(base), []);
});

test("detecta contagem errada, slot fora do vídeo e campos nulos", () => {
  const r = structuredClone(base);
  r.contagemFalada = 4;
  r.slots = [{ ...slot, inicioMs: 9500 }, { ...slot, id: "x", inicioMs: null as unknown as number }];
  const p = problemasDoRoteiro(r);
  assert.ok(p.some((m) => m.includes("contagem falada")));
  assert.ok(p.some((m) => m.includes("termina depois")));
  assert.ok(p.some((m) => m.includes("x: janela incompleta")));
});

test("uma voz por vídeo: só a voz mestre, salvo compatíveis declaradas", () => {
  assert.deepEqual(vozesDoRoteiro(base), ["api-1"]);
  assert.equal(conferirVoz(base, "api-1"), null);
  assert.match(conferirVoz(base, "local-1")!, /não é a voz mestre/);
  const misto = { ...base, audio: { ...base.audio, vozesCompativeis: ["local-1"] } };
  assert.deepEqual(vozesDoRoteiro(misto), ["api-1", "local-1"]);
  assert.equal(conferirVoz(misto, "local-1"), null);
  const semVoz = structuredClone(base) as unknown as { audio: Record<string, unknown> };
  delete semVoz.audio.vozMestre;
  assert.ok(problemasDoRoteiro(semVoz).some((m) => m.includes("vozMestre")));
});
