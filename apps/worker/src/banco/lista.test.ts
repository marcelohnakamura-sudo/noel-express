import { test } from "node:test";
import assert from "node:assert/strict";
import { lerListaDeNomes } from "./lista";

test("lê, normaliza, deduplica e recusa com motivo", () => {
  const r = lerListaDeNomes(["# comentário", "maria eduarda", "MARIA EDUARDA  # repetido", "", "Kauê", "Ana Clara Beatriz", "J0ão"].join("\n"));
  assert.equal(r.linhasLidas, 5);
  assert.deepEqual(r.nomes.map((n) => n.exibicao), ["Maria Eduarda", "Kauê"]);
  assert.deepEqual(r.repetidos.map((x) => x.linha), [3]);
  assert.deepEqual(r.recusados.map((x) => [x.linha, x.motivo.split(":")[0]]), [[6, "palavras"], [7, "caracteres"]]);
});

test("presenteador aceita até 3 palavras", () => {
  const r = lerListaDeNomes("Vovó Maria Helena\nTia Bia", "presenteador");
  assert.equal(r.nomes.length, 2);
});
