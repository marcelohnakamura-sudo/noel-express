import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { formatarDataMP, mapearStatusMP, ProvedorMercadoPago, validarAssinaturaMP } from "./mercadopago";

const SEGREDO = "segredo-de-teste";

function fetchFalso(respostas: { status: number; corpo: unknown }[]) {
  const chamadas: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, init });
    const r = respostas.shift()!;
    return new Response(JSON.stringify(r.corpo), { status: r.status });
  }) as unknown as typeof fetch;
  return { f, chamadas };
}

function assinar(dataId: string, requestId: string, ts: string) {
  const v1 = createHmac("sha256", SEGREDO).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest("hex");
  return `ts=${ts},v1=${v1}`;
}

test("criarCobranca envia Pix com idempotência, referência e expiração", async () => {
  const { f, chamadas } = fetchFalso([{
    status: 201,
    corpo: {
      id: 123456789, status: "pending", transaction_amount: 14.9, external_reference: "ped-1",
      date_of_expiration: "2026-12-23T12:00:00.000-03:00",
      point_of_interaction: { transaction_data: { qr_code: "000201...", qr_code_base64: "iVBOR...", ticket_url: "https://exemplo" } },
    },
  }]);
  const mp = new ProvedorMercadoPago({ accessToken: "TEST-token", segredoWebhook: SEGREDO, fetch: f });
  const c = await mp.criarCobranca({
    pedidoId: "ped-1", valorCentavos: 1490, descricao: "Vídeo do Papai Noel", emailPagador: "a@b.com",
    expiraEm: new Date("2026-12-23T15:00:00Z"), urlNotificacao: "https://exemplo/api/webhooks/pix",
  });
  assert.equal(c.idExterno, "123456789");
  assert.equal(c.status, "pendente");
  assert.equal(c.copiaECola, "000201...");
  const { url, init } = chamadas[0]!;
  assert.equal(url, "https://api.mercadopago.com/v1/payments");
  const h = init.headers as Record<string, string>;
  assert.equal(h.Authorization, "Bearer TEST-token");
  assert.equal(h["X-Idempotency-Key"], "pedido-ped-1");
  const corpo = JSON.parse(init.body as string);
  assert.equal(corpo.transaction_amount, 14.9);
  assert.equal(corpo.payment_method_id, "pix");
  assert.equal(corpo.external_reference, "ped-1");
  assert.equal(corpo.date_of_expiration, "2026-12-23T12:00:00.000-03:00");
  assert.equal(corpo.notification_url, "https://exemplo/api/webhooks/pix");
});

test("erro HTTP vira ErroProvedorPix com o status", async () => {
  const { f } = fetchFalso([{ status: 401, corpo: { message: "invalid token" } }]);
  const mp = new ProvedorMercadoPago({ accessToken: "x", segredoWebhook: SEGREDO, fetch: f });
  await assert.rejects(mp.consultar("1"), (e: { status?: number }) => e.status === 401);
});

test("consultar mapeia status, valor e referência", async () => {
  const { f, chamadas } = fetchFalso([{ status: 200, corpo: { id: 99, status: "approved", transaction_amount: 19.9, external_reference: "ped-9" } }]);
  const mp = new ProvedorMercadoPago({ accessToken: "x", segredoWebhook: SEGREDO, fetch: f });
  assert.deepEqual(await mp.consultar("99"), { idExterno: "99", status: "aprovado", statusOriginal: "approved", valorCentavos: 1990, pedidoId: "ped-9" });
  assert.equal(chamadas[0]!.url, "https://api.mercadopago.com/v1/payments/99");
  await assert.rejects(mp.consultar("../x"));
});

test("status do MP", () => {
  assert.equal(mapearStatusMP("approved"), "aprovado");
  assert.equal(mapearStatusMP("pending"), "pendente");
  assert.equal(mapearStatusMP("cancelled"), "cancelado");
  assert.equal(mapearStatusMP("refunded"), "estornado");
  assert.equal(mapearStatusMP("xyz"), "desconhecido");
});

test("data no fuso de Brasília", () => {
  assert.equal(formatarDataMP(new Date("2026-12-23T15:00:00Z")), "2026-12-23T12:00:00.000-03:00");
});

test("assinatura válida, adulterada e ausente", () => {
  const xs = assinar("123", "req-1", "1797765000");
  assert.deepEqual(validarAssinaturaMP({ xSignature: xs, xRequestId: "req-1", dataId: "123", segredo: SEGREDO }), { ok: true, ts: "1797765000" });
  assert.equal(validarAssinaturaMP({ xSignature: xs, xRequestId: "req-1", dataId: "124", segredo: SEGREDO }).ok, false);
  assert.equal(validarAssinaturaMP({ xSignature: xs, xRequestId: "req-2", dataId: "123", segredo: SEGREDO }).ok, false);
  assert.equal(validarAssinaturaMP({ xSignature: null, xRequestId: "req-1", dataId: "123", segredo: SEGREDO }).ok, false);
  assert.equal(validarAssinaturaMP({ xSignature: xs, xRequestId: "req-1", dataId: "123", segredo: "" }).ok, false);
});

test("data.id alfanumérico entra em minúsculas no manifesto", () => {
  const xs = assinar("abc123", "r", "1");
  assert.equal(validarAssinaturaMP({ xSignature: xs, xRequestId: "r", dataId: "ABC123", segredo: SEGREDO }).ok, true);
});

test("interpretarWebhook: pagamento assinado, outro tipo e falsificação", () => {
  const mp = new ProvedorMercadoPago({ accessToken: "x", segredoWebhook: SEGREDO });
  const headers = new Headers({ "x-signature": assinar("555", "req-9", "1"), "x-request-id": "req-9" });
  const corpo = JSON.stringify({ action: "payment.updated", type: "payment", data: { id: "555" } });
  assert.deepEqual(
    mp.interpretarWebhook({ headers, query: new URLSearchParams("data.id=555&type=payment"), corpo }),
    { tipo: "pagamento", notificacao: { idNotificacao: "req-9", idExterno: "555" } },
  );
  const r = mp.interpretarWebhook({ headers, query: new URLSearchParams("data.id=555&type=merchant_order"), corpo });
  assert.equal(r.tipo, "ignorar");
  const falso = mp.interpretarWebhook({ headers: new Headers({ "x-signature": "ts=1,v1=00", "x-request-id": "req-9" }), query: new URLSearchParams("data.id=555&type=payment"), corpo });
  assert.equal(falso.tipo, "invalido");
});
