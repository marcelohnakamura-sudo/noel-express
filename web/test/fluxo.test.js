// Testes do fluxo completo, em modo simulado (sem chaves).
// 1) unidade: trava do render (dois acessos ao mesmo tempo geram um vídeo só)
// 2) API: validações e erros
// 3) ponta a ponta num celular emulado: nome → Pix → vídeo → baixar/compartilhar
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "noel-teste-"));
Object.assign(process.env, { NOEL_TMP: TMP, SIMULADO_APROVA_EM_S: "2",
  TTS_PROVEDOR: process.env.TTS_PROVEDOR || "silencio" });
const PORTA = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORTA}`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

test("trava: dois acessos simultâneos geram um único vídeo", async () => {
  const { criarPedido, avancarPedido } = await import("../lib/pedidos.js");
  const { pedido } = await criarPedido({ nome: "Teste", email: "a@b.com" });
  await esperar(2100);
  const pago = await avancarPedido(pedido.codigo, { gerar: true });
  assert.equal(pago.status, "pago", "confirmar o pagamento não pode gerar o vídeo na mesma chamada");
  const [a, b] = await Promise.all([avancarPedido(pedido.codigo, { gerar: true }),
    avancarPedido(pedido.codigo, { gerar: true })]);
  const final = await avancarPedido(pedido.codigo);
  assert.equal(final.status, "pronto");
  assert.equal(final.tentativas, 1, "renderizou mais de uma vez");
  assert.ok([a.status, b.status].includes("pronto"));
});

test("validação do pedido", async () => {
  const { validarPedido } = await import("../lib/validar.js");
  assert.ok(validarPedido({ nome: "Kauã", de: "Vovó Lúcia", email: "x@y.com.br" }).ok);
  assert.ok(validarPedido({ nome: "Maria-Luísa", email: "x@y.com" }).ok);
  assert.ok(validarPedido({ nome: "D'Ávila", email: "x@y.com" }).ok);
  for (const nome of ["", "R2D2", "<b>oi</b>", "a".repeat(31), "Ana'); drop"])
    assert.equal(validarPedido({ nome, email: "x@y.com" }).ok, false, nome);
  assert.equal(validarPedido({ nome: "Ana", email: "sem-arroba" }).ok, false);
});

test("API e celular, ponta a ponta", async (t) => {
  const srv = spawn(process.execPath, ["dev-server.js"], { cwd: RAIZ,
    env: { ...process.env, PORT: String(PORTA) }, stdio: ["ignore", "pipe", "pipe"] });
  let logErros = "";
  srv.stderr.on("data", (d) => (logErros += d));
  t.after(() => srv.kill());
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + "/api/config"); break; } catch { await esperar(100); }
  }

  await t.test("API recusa dados ruins", async () => {
    let r = await fetch(BASE + "/api/pedidos", { method: "POST", body: JSON.stringify({ nome: "R2D2", email: "a@b.com" }),
      headers: { "Content-Type": "application/json" } });
    assert.equal(r.status, 400);
    assert.ok((await r.json()).campos.nome);
    assert.equal((await fetch(BASE + "/api/pedidos/xyz")).status, 400);
    assert.equal((await fetch(BASE + "/api/pedidos/NOELZZZZZZZZ")).status, 404);
    r = await fetch(BASE + "/api/eventos", { method: "POST", body: JSON.stringify({ evento: "hack" }) });
    assert.equal(r.status, 400);
    assert.equal((await fetch(BASE + "/../package.json")).status, 404);
  });

  await t.test("fluxo no celular", async () => {
    const { chromium, devices } = createRequire(import.meta.url)("playwright");
    const b = await chromium.launch();
    t.after(() => b.close());
    const ctx = await b.newContext({ ...devices["iPhone 13"], acceptDownloads: true });
    const pg = await ctx.newPage();
    const errosJs = [];
    pg.on("pageerror", (e) => errosJs.push(e.message));
    await pg.goto(BASE);
    assert.ok(await pg.isVisible("#teste"), "faixa de modo simulado");

    await pg.fill("#nome", "Kauã");
    await pg.fill("#de", "Vovó Lúcia");
    await pg.fill("#email", "teste@exemplo.com");
    await pg.click("#enviar");
    await pg.waitForSelector("#pagamento:not(.oculto)");
    assert.match(await pg.inputValue("#pix"), /PIX-SIMULADO-NOEL/);
    const codigo = (await pg.textContent("[data-codigo]")).trim();

    const t0 = Date.now();
    await pg.waitForSelector("#gerando:not(.oculto)", { timeout: 15_000 });   // tela de "embrulhando" aparece
    await pg.waitForSelector("#pronto:not(.oculto)", { timeout: 90_000 });
    const espera = (Date.now() - t0) / 1000;
    const dur = await pg.$eval("#video", (v) => new Promise((ok) =>
      v.readyState >= 1 ? ok(v.duration) : v.addEventListener("loadedmetadata", () => ok(v.duration))));
    assert.ok(Math.abs(dur - 70) < 0.5, "duração do vídeo: " + dur);
    assert.match(pg.url(), new RegExp("pedido=" + codigo));

    const href = await pg.getAttribute("#baixar", "href");
    const dl = await fetch(BASE + href);
    assert.equal(dl.status, 200);
    assert.match(dl.headers.get("content-disposition"), /attachment/);
    assert.ok(await pg.isVisible("#compartilhar"));

    // link guardado: abrir de novo mostra o vídeo direto
    const pg2 = await ctx.newPage();
    await pg2.goto(`${BASE}/?pedido=${codigo}`);
    await pg2.waitForSelector("#pronto:not(.oculto)");

    assert.deepEqual(errosJs, []);
    console.log(`   pedido ${codigo}: vídeo de ${dur.toFixed(1)}s pronto ${espera.toFixed(1)}s após gerar o Pix`);
  });
  assert.equal(logErros.trim(), "", "erros no servidor");
});
