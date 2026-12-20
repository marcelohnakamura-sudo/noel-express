/**
 * Testes contra um Postgres real. Rodam só com DATABASE_URL_TESTE definido
 * (ex.: o Postgres do docker compose). Cada execução usa um schema novo.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import {
  concluirJob, confirmarPagamento, criarPedido, expirarPedidos, falharJob,
  pegarProximoJob, reenfileirar, registrarCobranca, registrarEvento, buscarPedido, registrarCacheTTS, resumoCacheTTS,
  listarPedidosDoEmail, buscarPedidoDoEmail, travaPostgres,
  agendarGenericosVencidos, avisosPendentes, listarParaResgate, registrarEscolhaCliente, videoDisponivel,
} from "./index";
import { migrar } from "./migrar";

const URL = process.env.DATABASE_URL_TESTE;
const schema = `teste_${randomBytes(4).toString("hex")}`;
let sql: postgres.Sql;

async function novoPedidoPendente(valor = 1490, txid = randomBytes(4).toString("hex")) {
  const id = await criarPedido(sql, { email: "Pai@Exemplo.com", nomeCrianca: "Ana", nomeCriancaChave: "ana", presenteador: null, valorCentavos: valor, roteiroVersao: "dev" });
  await registrarCobranca(sql, id, "falso", { idExterno: txid, copiaECola: "x", qrCodeBase64: null, urlInstrucoes: null, expiraEm: new Date(Date.now() + 3600_000) });
  return { id, txid };
}

describe("banco (pedidos e fila)", { skip: !URL && "DATABASE_URL_TESTE não definido" }, () => {
  before(async () => {
    const admin = postgres(URL!, { onnotice: () => {} });
    await admin.unsafe(`create schema ${schema}`);
    await admin.end();
    sql = postgres(URL!, { onnotice: () => {}, connection: { search_path: schema }, max: 12 });
    const aplicadas = await migrar(sql);
    assert.ok(aplicadas.length >= 3);
    assert.deepEqual(await migrar(sql), [], "segunda execução não reaplica nada");
  });

  after(async () => {
    await sql?.unsafe(`drop schema ${schema} cascade`);
    await sql?.end();
  });

  test("e-mail do cliente é normalizado e reaproveitado", async () => {
    const a = await novoPedidoPendente();
    const b = await novoPedidoPendente();
    const [pa, pb] = [await buscarPedido(sql, a.id), await buscarPedido(sql, b.id)];
    assert.equal(pa!.email, "pai@exemplo.com");
    assert.equal(pa!.status, "aguardando_pagamento");
    assert.equal(pb!.email, pa!.email);
    assert.equal(await buscarPedido(sql, "nao-e-uuid"), null);
  });

  test("confirmação é única mesmo com 10 webhooks simultâneos", async () => {
    const { id, txid } = await novoPedidoPendente();
    const r = await Promise.all(Array.from({ length: 10 }, () => confirmarPagamento(sql, { pedidoId: id, provedor: "falso", idExterno: txid, valorCentavos: 1490 })));
    assert.equal(r.filter((x) => x === "confirmado").length, 1);
    assert.equal(r.filter((x) => x === "ja_processado").length, 9);
    const [linha] = await sql<{ n: number }[]>`select count(*)::int as n from jobs_render where pedido_id = ${id}`;
    const n = linha!.n;
    assert.equal(n, 1);
    assert.equal((await buscarPedido(sql, id))!.status, "na_fila");
  });

  test("pagamento de outra cobrança ou com valor diferente não confirma", async () => {
    const { id, txid } = await novoPedidoPendente();
    assert.equal(await confirmarPagamento(sql, { pedidoId: id, provedor: "falso", idExterno: "outro", valorCentavos: 1490 }), "nao_encontrado");
    assert.equal(await confirmarPagamento(sql, { pedidoId: id, provedor: "mercadopago", idExterno: txid, valorCentavos: 1490 }), "nao_encontrado");
    assert.equal(await confirmarPagamento(sql, { pedidoId: id, provedor: "falso", idExterno: txid, valorCentavos: 100 }), "valor_divergente");
    const p = await buscarPedido(sql, id);
    assert.equal(p!.status, "aguardando_pagamento");
    assert.match(p!.erro_motivo!, /valor pago/);
  });

  test("notificação repetida é detectada", async () => {
    assert.equal(await registrarEvento(sql, "falso", "notif-1", "pg-1", { a: 1 }), true);
    assert.equal(await registrarEvento(sql, "falso", "notif-1", "pg-1", { a: 1 }), false);
  });

  test("Pix pago depois de expirar ainda gera o vídeo", async () => {
    const { id, txid } = await novoPedidoPendente();
    await sql`update pedidos set pix_expira_em = now() - interval '1 hour' where id = ${id}`;
    assert.ok((await expirarPedidos(sql)) >= 1);
    assert.equal((await buscarPedido(sql, id))!.status, "expirado");
    assert.equal(await confirmarPagamento(sql, { pedidoId: id, provedor: "falso", idExterno: txid, valorCentavos: 1490 }), "confirmado");
  });

  test("fila: um job por worker, reagendamento, erro após 3 tentativas e conclusão", async () => {
    await sql`update jobs_render set concluido_em = now()`; // isola dos testes anteriores
    const { id, txid } = await novoPedidoPendente();
    await confirmarPagamento(sql, { pedidoId: id, provedor: "falso", idExterno: txid, valorCentavos: 1490 });

    const [j1, j2] = await Promise.all([pegarProximoJob(sql, "w1"), pegarProximoJob(sql, "w2")]);
    const job = j1 ?? j2;
    assert.ok(job && !(j1 && j2), "exatamente um worker pega o job");
    assert.equal(job.nomeCrianca, "Ana");
    assert.equal((await buscarPedido(sql, id))!.status, "renderizando");

    assert.equal(await falharJob(sql, job, "ffmpeg caiu"), "reagendado");
    assert.equal(await pegarProximoJob(sql, "w1"), null, "reagendado fica esperando");
    assert.equal((await buscarPedido(sql, id))!.status, "na_fila");

    await sql`update jobs_render set proxima_tentativa_em = now() where pedido_id = ${id}`;
    const t2 = (await pegarProximoJob(sql, "w1"))!;
    assert.equal(t2.tentativas, 2);
    await falharJob(sql, t2, "de novo");
    await sql`update jobs_render set proxima_tentativa_em = now() where pedido_id = ${id}`;
    const t3 = (await pegarProximoJob(sql, "w1"))!;
    assert.equal(await falharJob(sql, t3, "terceira"), "erro");
    const p = (await buscarPedido(sql, id))!;
    assert.equal(p.status, "erro");
    assert.equal(p.erro_motivo, "terceira");

    assert.equal(await reenfileirar(sql, id), true);
    assert.equal(await reenfileirar(sql, id), false, "não duplica job aberto");
    const t4 = (await pegarProximoJob(sql, "w1"))!;
    await concluirJob(sql, t4, { videoCaminho: `pedidos/${id}/video.mp4`, duracaoMs: 300000, tempoMs: 9000 });
    const pronto = (await buscarPedido(sql, id))!;
    assert.equal(pronto.status, "pronto");
    assert.equal(pronto.video_caminho, `pedidos/${id}/video.mp4`);
  });

  test("D-007: falha definitiva vai direto para erro, com aviso ao dono e prazo de resgate", async () => {
    await sql`update jobs_render set concluido_em = now()`;
    const { id, txid } = await novoPedidoPendente();
    await confirmarPagamento(sql, { pedidoId: id, provedor: "falso", idExterno: txid, valorCentavos: 1490 });
    const job = (await pegarProximoJob(sql, "w1"))!;
    assert.equal(job.generico, false);
    assert.equal(await falharJob(sql, job, "nome não cabe", 3, { definitivo: true }), "erro", "sem novas tentativas");
    const [p] = await sql<{ status: string; erro_em: Date | null }[]>`select status, erro_em from pedidos where id = ${id}`;
    assert.equal(p!.status, "erro");
    assert.ok(p!.erro_em, "começa o prazo de resgate");
    const avisos = (await avisosPendentes(sql)).filter((a) => a.pedido_id === id);
    assert.deepEqual(avisos.map((a) => [a.tipo, a.detalhe]), [["dono_pedido_erro", "nome não cabe"]]);
    assert.ok((await listarParaResgate(sql)).some((r) => r.id === id && r.status === "erro" && !r.generico_tentado));
  });

  test("D-007: vídeo genérico depois do prazo, escolha do cliente e resgate com o nome", async () => {
    await sql`update jobs_render set concluido_em = now()`;
    const { id, txid } = await novoPedidoPendente();
    await confirmarPagamento(sql, { pedidoId: id, provedor: "falso", idExterno: txid, valorCentavos: 1490 });
    await falharJob(sql, (await pegarProximoJob(sql, "w1"))!, "modelo caiu", 1);
    assert.equal(await reenfileirar(sql, id, { generico: true }), true, "manual: genérico na hora (pedidos:generico)");
    // desfaz o manual para testar o automático
    await sql`delete from jobs_render where pedido_id = ${id} and generico`;
    await sql`update pedidos set status = 'erro' where id = ${id}`;

    assert.deepEqual(await agendarGenericosVencidos(sql, 120), [], "dentro do prazo, nada");
    await sql`update pedidos set erro_em = now() - interval '121 minutes' where id = ${id}`;
    assert.deepEqual(await agendarGenericosVencidos(sql, 0), [], "prazo 0 = só manual");
    assert.deepEqual(await agendarGenericosVencidos(sql, 120), [id]);
    assert.deepEqual(await agendarGenericosVencidos(sql, 120), [], "uma vez só");

    const g = (await pegarProximoJob(sql, "w1"))!;
    assert.equal(g.generico, true);
    await concluirJob(sql, g, { videoCaminho: `pedidos/${id}/video.mp4`, duracaoMs: 300000, tempoMs: 9000 });
    let c = (await buscarPedidoDoEmail(sql, id, "pai@exemplo.com"))!;
    assert.equal(c.entrega, "generica");
    assert.equal(videoDisponivel(c), true);
    assert.ok((await avisosPendentes(sql)).some((a) => a.pedido_id === id && a.tipo === "cliente_video_generico"));
    assert.equal(await reenfileirar(sql, id, { generico: true }), false, "genérico só para pedido em erro");

    assert.equal(await registrarEscolhaCliente(sql, { pedidoId: id, email: "outra@exemplo.com", escolha: "reembolso" }), false, "só o dono do e-mail");
    assert.equal(await registrarEscolhaCliente(sql, { pedidoId: id, email: "PAI@exemplo.com", escolha: "reenvio" }), true);
    assert.equal(await registrarEscolhaCliente(sql, { pedidoId: id, email: "pai@exemplo.com", escolha: "reembolso" }), false, "uma vez só");
    assert.ok((await avisosPendentes(sql)).some((a) => a.pedido_id === id && a.tipo === "dono_escolha_cliente" && a.detalhe === "reenvio"));

    // Resgate: o vídeo genérico continua disponível enquanto a versão com o nome é refeita.
    assert.equal(await reenfileirar(sql, id), true);
    c = (await buscarPedidoDoEmail(sql, id, "pai@exemplo.com"))!;
    assert.equal(c.status, "na_fila");
    assert.equal(videoDisponivel(c), true);
    const r = (await pegarProximoJob(sql, "w1"))!;
    assert.equal(r.generico, false);
    await concluirJob(sql, r, { videoCaminho: `pedidos/${id}/video.mp4`, duracaoMs: 300000, tempoMs: 9000 });
    c = (await buscarPedidoDoEmail(sql, id, "pai@exemplo.com"))!;
    assert.equal(c.entrega, "personalizada");
    assert.ok((await avisosPendentes(sql)).some((a) => a.pedido_id === id && a.tipo === "cliente_video_com_nome"));
    assert.equal(await registrarEscolhaCliente(sql, { pedidoId: id, email: "pai@exemplo.com", escolha: "reembolso" }), false);
  });

  test("D-007: pedido sem vídeo e fora do pronto não fica disponível", () => {
    assert.equal(videoDisponivel({ status: "na_fila", video_caminho: "x", entrega: "personalizada" }), false);
    assert.equal(videoDisponivel({ status: "erro", video_caminho: null, entrega: "generica" }), false);
    assert.equal(videoDisponivel({ status: "pronto", video_caminho: "x", entrega: "personalizada" }), true);
  });

  test("cache de TTS: registro idempotente e resumo por voz", async () => {
    const r = { caminho: "tts-cache/local-1/dev/elogio/muito-bem-ana-x.wav", vozHash: "local-1", roteiroVersao: "dev", slotId: "elogio", campo: "nome", nomeChave: "ana", texto: "Muito bem, Ana!", origem: "pre_aquecido" as const };
    assert.equal(await registrarCacheTTS(sql, r), true);
    assert.equal(await registrarCacheTTS(sql, r), false);
    await registrarCacheTTS(sql, { ...r, caminho: "tts-cache/local-1/dev/fim/x.wav", slotId: "fim" });
    assert.deepEqual([...(await resumoCacheTTS(sql))], [{ voz_hash: "local-1", origem: "pre_aquecido", nomes: 1, audios: 2 }]);
  });
  test("meus vídeos: só pedidos pagos do próprio e-mail, sem diferenciar maiúsculas", async () => {
    const { id, txid } = await novoPedidoPendente();
    assert.equal((await listarPedidosDoEmail(sql, "pai@exemplo.com")).some((p) => p.id === id), false, "pendente não aparece");
    assert.equal(await confirmarPagamento(sql, { pedidoId: id, provedor: "falso", idExterno: txid, valorCentavos: 1490 }), "confirmado");
    const lista = await listarPedidosDoEmail(sql, "  PAI@exemplo.COM ");
    assert.ok(lista.some((p) => p.id === id && p.status === "na_fila"));
    assert.equal((await buscarPedidoDoEmail(sql, id, "pai@exemplo.com"))?.id, id);
    assert.equal(await buscarPedidoDoEmail(sql, id, "outra@exemplo.com"), null);
    assert.equal(await buscarPedidoDoEmail(sql, "nao-e-uuid", "pai@exemplo.com"), null);
    assert.equal((await listarPedidosDoEmail(sql, "outra@exemplo.com")).length, 0);
  });
  test("trava entre instâncias (D-006): mesma frase em fila, frases diferentes em paralelo", async () => {
    // Duas "instâncias" = duas conexões independentes ao mesmo banco.
    const outra = postgres(URL!, { onnotice: () => {}, connection: { search_path: schema }, max: 2 });
    try {
      const eventos: string[] = [];
      const trabalho = (nome: string) => async () => {
        eventos.push(`${nome}:inicio`);
        await new Promise((r) => setTimeout(r, 200));
        eventos.push(`${nome}:fim`);
        return nome;
      };
      const t1 = travaPostgres(sql);
      const t2 = travaPostgres(outra);
      const r = await Promise.all([t1("tts:thalyta", trabalho("a")), t2("tts:thalyta", trabalho("b"))]);
      assert.deepEqual(r, ["a", "b"]);
      assert.deepEqual(eventos.map((e) => e.split(":")[1]), ["inicio", "fim", "inicio", "fim"], "a mesma frase nunca gera em paralelo");

      eventos.length = 0;
      await Promise.all([t1("tts:kalebe", trabalho("c")), t2("tts:maria", trabalho("d"))]);
      assert.deepEqual(eventos.slice(0, 2).map((e) => e.split(":")[1]), ["inicio", "inicio"], "frases diferentes não esperam");

      await assert.rejects(t1("tts:erro", async () => { throw new Error("modelo caiu"); }), /modelo caiu/);
      assert.equal(await t2("tts:erro", async () => "liberada"), "liberada", "erro solta a trava");
    } finally {
      await outra.end();
    }
  });
});
