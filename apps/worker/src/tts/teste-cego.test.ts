import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { caracteres, paginaDeEscuta, planejarAmostras, sortearLetras, type FrasesTeste } from "./teste-cego";
import { escaparXml, montarSsml } from "./provedores/azure";

const frases = JSON.parse(readFileSync(join(import.meta.dirname, "../../../../docs/teste-cego-voz/frases.json"), "utf8")) as FrasesTeste;

test("plano cobre narração, todos os nomes e as emendas, sem síntese repetida", () => {
  const { pedacos, amostras } = planejarAmostras(frases);
  assert.equal(amostras.length, 1 + frases.nomes.length + frases.emenda.nomes.length);
  for (const n of frases.nomes) assert.ok(pedacos.some((p) => p.texto.includes(n)), n);
  assert.equal(new Set(pedacos.map((p) => p.id)).size, pedacos.length);
  assert.equal(pedacos.filter((p) => p.id === "emenda-antes").length, 1, "narração da emenda sintetizada uma vez só");
  assert.ok(caracteres(pedacos) < 2000, "teste barato: poucos milhares de caracteres por voz");
});

test("sorteio de letras é uma permutação", () => {
  const r = sortearLetras(["a", "b", "c"], () => 0);
  assert.deepEqual(r.map((x) => x.letra), ["A", "B", "C"]);
  assert.deepEqual([...r.map((x) => x.candidato)].sort(), ["a", "b", "c"]);
});

test("página de escuta não revela provedores", () => {
  const html = paginaDeEscuta(["A", "B"], planejarAmostras(frases).amostras);
  assert.ok(!/elevenlabs|azure|openai/i.test(html));
  assert.ok(html.includes("voz-A/01-maria-eduarda.m4a"));
});

test("SSML escapa nomes com apóstrofo e símbolos", () => {
  assert.equal(escaparXml("D'Ávila & <x>"), "D&apos;Ávila &amp; &lt;x&gt;");
  assert.match(montarSsml("Oi, D'Ávila!", "pt-BR-AntonioNeural", "-8%", "-8%"), /Oi, D&apos;Ávila!<\/prosody>/);
});

test("emenda mista cruza voz local e vozes de API, sem denunciar a local", async () => {
  const { planejarMisturas, amostrasMistas } = await import("./teste-cego");
  const sorteio = [{ letra: "A", id: "azure" }, { letra: "B", id: "local" }, { letra: "C", id: "elevenlabs" }];
  assert.deepEqual(planejarMisturas(sorteio), [
    { letraNarracao: "A", letraNome: "B" },
    { letraNarracao: "B", letraNome: "A" },
    { letraNarracao: "C", letraNome: "B" },
  ]);
  assert.deepEqual(planejarMisturas([{ letra: "A", id: "azure" }, { letra: "B", id: "openai" }]), [], "sem local, sem mistura");
  assert.deepEqual(planejarMisturas([{ letra: "A", id: "local" }]), [], "só local, sem mistura");
  assert.equal(amostrasMistas(frases).length, frases.emenda.nomes.length);
});
