import { test } from "node:test";
import assert from "node:assert/strict";
import { validarNomeCrianca, validarPresenteador } from "./nome";

function ok(entrada: string) {
  const r = validarNomeCrianca(entrada);
  assert.ok(r.ok, `esperava aceitar "${entrada}", veio ${JSON.stringify(r)}`);
  return r.nome;
}
function recusa(entrada: string, motivo: string) {
  const r = validarNomeCrianca(entrada);
  assert.deepEqual(r, { ok: false, motivo }, `"${entrada}"`);
}

test("normaliza espaços e capitalização", () => {
  assert.deepEqual(ok("  maria   eduarda "), { exibicao: "Maria Eduarda", chave: "maria eduarda" });
  assert.equal(ok("JOÃO").exibicao, "João");
});

test("preserva acentos na chave do cache", () => {
  assert.equal(ok("ícaro").chave, "ícaro");
  assert.notEqual(ok("Ícaro").chave, ok("Icaro").chave);
});

test("NFC: mesma chave para acento composto e decomposto", () => {
  assert.equal(ok("Jose\u0301").chave, ok("José").chave);
});

test("hífen e apóstrofo", () => {
  assert.equal(ok("ana-júlia").exibicao, "Ana-Júlia");
  assert.equal(ok("d’ávila").exibicao, "D'Ávila");
});

test("nomes brasileiros diversos são aceitos", () => {
  for (const n of ["Kauê", "Thalyta", "Ýago", "Heitor", "Pedro Henrique", "Maria Cecília", "Enzo", "Lívia", "Ayla"]) ok(n);
});

test("conectores ficam minúsculos", () => {
  assert.equal(ok("maria DA").exibicao, "Maria da");
});

test("recusas", () => {
  recusa("", "vazio");
  recusa("   ", "vazio");
  recusa("A", "vazio");
  recusa("Ana2", "caracteres");
  recusa("Ana 🎄", "caracteres");
  recusa("www.site.com", "caracteres");
  recusa("Aaaaana", "caracteres");
  recusa("Maria Eduarda Silva", "palavras");
  recusa("Maximilianoaugustinoo", "longo"); // 21 caracteres
  recusa("Maximilianoaugustino Bo", "longo");
});

test("bloqueio por palavra inteira, sem falso positivo", () => {
  recusa("porra", "bloqueado");
  recusa("Caralhó", "bloqueado");
  recusa("Foda-se", "bloqueado");
  for (const n of ["Cuca", "Paula", "Rolando", "Bosco", "Merlin"]) ok(n);
});

test("presenteador aceita até 3 palavras", () => {
  const r = validarPresenteador("vovó e vovô");
  assert.ok(r.ok);
  assert.equal(r.ok && r.nome.exibicao, "Vovó e Vovô");
  assert.deepEqual(validarPresenteador("tio joão e tia ana"), { ok: false, motivo: "palavras" });
});
