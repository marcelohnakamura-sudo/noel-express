import { test } from "node:test";
import assert from "node:assert/strict";
import { apurar, paginaTesteEmenda, selecionarAmostras, type AmostraEmenda, type RespostasOuvinte } from "./teste-emenda";

const semAcaso = (n: number) => n - 1; // determinístico

test("seleção equilibra tipos e trechos e não repete trecho × nome", () => {
  const trechos = ["chamado", "meio", "despedida"];
  const a = selecionarAmostras(trechos, ["Ana", "Kauê", "Ayla", "Heitor", "Ícaro", "Bia"], 24, semAcaso);
  assert.equal(a.length, 18); // 3 trechos × 6 nomes
  for (const t of ["clone", "premium", "continua"]) assert.equal(a.filter((x) => x.tipo === t).length, 6);
  for (const t of trechos) {
    assert.equal(a.filter((x) => x.trecho === t).length, 6);
    for (const tipo of ["clone", "premium", "continua"]) assert.equal(a.filter((x) => x.trecho === t && x.tipo === tipo).length, 2, `${t}/${tipo}`);
  }
  assert.equal(new Set(a.map((x) => `${x.trecho}|${x.nome}`)).size, 18);
  assert.deepEqual(a.map((x) => x.rotulo).slice(0, 3), ["01", "02", "03"]);
});

test("seleção limita ao que existe", () => {
  assert.equal(selecionarAmostras(["a"], ["X", "Y"], 24).length, 2);
});

test("página não revela tipo nem nome do arquivo de origem", () => {
  const html = paginaTesteEmenda("t1", [{ rotulo: "01", arquivo: "amostras/01.m4a" }]);
  assert.match(html, /Amostra 01/);
  assert.doesNotMatch(html, /clone|premium|continua/);
});

const gab: AmostraEmenda[] = [
  { rotulo: "01", tipo: "clone", trecho: "meio", nome: "Ana" },
  { rotulo: "02", tipo: "premium", trecho: "meio", nome: "Bia" },
  { rotulo: "03", tipo: "continua", trecho: "meio", nome: "Kauê" },
];
const ouvintes = (n: number, clone: "sim" | "nao"): RespostasOuvinte[] =>
  Array.from({ length: n }, (_, i) => ({ teste: "t1", ouvinte: `o${i}`, respostas: { "01": clone, "02": "nao", "03": "nao" } }));

test("apuração aprova quando o clone não é percebido", () => {
  const r = apurar(gab, ouvintes(5, "nao"), "t1");
  assert.equal(r.veredito.passou, true);
  assert.equal(r.porTipo.clone.taxa, 0);
});

test("apuração reprova quando o clone denuncia a emenda", () => {
  const r = apurar(gab, ouvintes(6, "sim"), "t1");
  assert.equal(r.veredito.passou, false);
  assert.match(r.veredito.motivos.join("\n"), /VOZ clonada/);
  assert.equal(r.porTrechoClone.meio!.taxa, 1);
});

test("apuração ignora respostas de outro teste e exige mínimo de ouvintes", () => {
  const r = apurar(gab, [...ouvintes(2, "nao"), { teste: "outro", ouvinte: "x", respostas: { "01": "sim" } }], "t1");
  assert.equal(r.ouvintes, 2);
  assert.match(r.veredito.motivos[0]!, /poucos ouvintes/);
});
