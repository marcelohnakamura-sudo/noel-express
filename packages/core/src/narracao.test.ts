import { test } from "node:test";
import assert from "node:assert/strict";
import { arquivoControle, falasDeReferencia, pendenciasDoTexto, planejarNarracao, problemasDaNarracao, type Narracao } from "./narracao";

const base = (): Narracao => ({
  roteiro: "t",
  status: "rascunho",
  voz: { plataforma: "x", modelo: null, voz: null, stability: null, similarityBoost: null, useSpeakerBoost: null, speed: null },
  sequencia: [
    { tipo: "fala", id: "010-oi", cena: "a", texto: "Ho, ho, ho!" },
    { tipo: "pausa", ms: 500 },
    { tipo: "slot", slot: "nome", janelaMs: 2000 },
    { tipo: "fala", id: "020-meio", cena: "a", texto: "Os duendes...", referencia: true },
    { tipo: "fala", id: "030-fim", cena: "b", texto: "Eram {contagem} presentes!", inicioMs: 10_000 },
  ],
  testeEmenda: { nomes: ["Kauê"], trechos: [{ id: "t1", antes: "010-oi", slot: "nome", depois: "020-meio" }] },
});

test("narração válida não tem problemas", () => {
  assert.deepEqual(problemasDaNarracao(base(), ["nome"]), []);
});

test("acusa slot ausente, repetido, inexistente e falta de referência", () => {
  const n = base();
  n.sequencia.push({ tipo: "slot", slot: "nome", janelaMs: 1000 }, { tipo: "slot", slot: "xis", janelaMs: 1000 });
  for (const i of n.sequencia) if (i.tipo === "fala") i.referencia = false;
  const p = problemasDaNarracao(n, ["nome", "outro"]).join("\n");
  assert.match(p, /slot nome: aparece 2/);
  assert.match(p, /slot outro: aparece 0/);
  assert.match(p, /slot xis: não existe/);
  assert.match(p, /nenhuma fala marcada como referência/);
});

test("acusa id fora do padrão e fora de ordem", () => {
  const n = base();
  n.sequencia.push({ tipo: "fala", id: "015-volta", cena: "b", texto: "x" }, { tipo: "fala", id: "Abc", cena: "b", texto: "x" });
  const p = problemasDaNarracao(n, ["nome"]).join("\n");
  assert.match(p, /015-volta: fora de ordem/);
  assert.match(p, /"Abc": id deve ser/);
});

test("pendências de texto apontam marcadores a preencher", () => {
  assert.deepEqual(pendenciasDoTexto(base()), ["fala 030-fim: preencher {contagem}"]);
});

test("planejamento posiciona slots e respeita início fixo", () => {
  const d: Record<string, number> = { "010-oi": 1200, "020-meio": 3000, "030-fim": 2000 };
  const p = planejarNarracao(base().sequencia, (id) => d[id]!);
  assert.deepEqual(p.slots, [{ id: "nome", inicioMs: 1700, duracaoMaxMs: 2000 }]);
  assert.deepEqual(p.falas.map((f) => f.inicioMs), [0, 3700, 10_000]);
  assert.equal(p.totalMs, 12_000);
  assert.deepEqual(p.problemas, []);
});

test("início fixo antes do fim do item anterior é problema", () => {
  const d: Record<string, number> = { "010-oi": 1200, "020-meio": 9000, "030-fim": 2000 };
  const p = planejarNarracao(base().sequencia, (id) => d[id]!);
  assert.match(p.problemas[0]!, /030-fim: fixada em 10000 ms/);
});

test("referências e nomes de arquivo de controle", () => {
  assert.deepEqual(falasDeReferencia(base()).map((f) => f.id), ["020-meio"]);
  assert.equal(arquivoControle("frase", "meio", "Maria Eduarda"), "controle-frase-meio-maria-eduarda");
  assert.equal(arquivoControle("continua", "fim", "Kauê"), "controle-continua-fim-kaue");
});
