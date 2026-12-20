/**
 * Pedidos e confirmação de pagamento.
 * Regra de ouro: o pagamento só é confirmado UMA vez, numa transação que
 * trava o pedido, muda o status e cria o job de render. Webhook repetido,
 * fora de ordem ou concorrente cai em "ja_processado".
 */
import type postgres from "postgres";
import type { StatusPedido } from "@noel/core";
import { registrarAviso } from "./fila";

type Sql = postgres.Sql | postgres.TransactionSql;

export interface Pedido {
  id: string;
  email: string;
  nome_crianca: string;
  presenteador: string | null;
  roteiro_versao: string;
  status: StatusPedido;
  valor_centavos: number;
  pix_provedor: string | null;
  pix_txid: string | null;
  pix_copia_e_cola: string | null;
  pix_qr_base64: string | null;
  pix_url_instrucoes: string | null;
  pix_expira_em: Date | null;
  pago_em: Date | null;
  video_caminho: string | null;
  erro_motivo: string | null;
  criado_em: Date;
}

export async function criarPedido(
  sql: Sql,
  p: { email: string; nomeCrianca: string; nomeCriancaChave: string; presenteador: string | null; valorCentavos: number; roteiroVersao: string },
): Promise<string> {
  const [c] = await sql<{ id: string }[]>`
    insert into clientes (email) values (${p.email.trim().toLowerCase()})
    on conflict (email) do update set email = excluded.email
    returning id`;
  const [pedido] = await sql<{ id: string }[]>`
    insert into pedidos (cliente_id, nome_crianca, nome_crianca_chave, presenteador, valor_centavos, roteiro_versao)
    values (${c!.id}, ${p.nomeCrianca}, ${p.nomeCriancaChave}, ${p.presenteador}, ${p.valorCentavos}, ${p.roteiroVersao})
    returning id`;
  return pedido!.id;
}

export async function registrarCobranca(
  sql: Sql,
  pedidoId: string,
  provedor: string,
  c: { idExterno: string; copiaECola: string; qrCodeBase64: string | null; urlInstrucoes: string | null; expiraEm: Date },
): Promise<void> {
  await sql`
    update pedidos set
      pix_provedor = ${provedor}, pix_txid = ${c.idExterno}, pix_copia_e_cola = ${c.copiaECola},
      pix_qr_base64 = ${c.qrCodeBase64}, pix_url_instrucoes = ${c.urlInstrucoes}, pix_expira_em = ${c.expiraEm},
      atualizado_em = now()
    where id = ${pedidoId}`;
}

export async function buscarPedido(sql: Sql, id: string): Promise<Pedido | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [p] = await sql<Pedido[]>`
    select p.*, c.email from pedidos p join clientes c on c.id = p.cliente_id where p.id = ${id}`;
  return p ?? null;
}

/** Resumo para "meus vídeos" (sem dados de Pix). */
export interface PedidoDoCliente {
  id: string;
  nome_crianca: string;
  status: StatusPedido;
  video_caminho: string | null;
  criado_em: Date;
  /** D-007: "generica" = entregue com a saudação genérica, sem o nome. */
  entrega: "personalizada" | "generica";
  escolha_cliente: "reenvio" | "reembolso" | null;
}

/**
 * O cliente pode assistir? Pronto, ou já entregue com o vídeo genérico (D-007): esse continua
 * disponível enquanto a versão com o nome é refeita, e mesmo se o resgate falhar (o arquivo só é
 * substituído quando o novo render termina).
 */
export function videoDisponivel(p: Pick<PedidoDoCliente, "status" | "video_caminho" | "entrega">): boolean {
  return !!p.video_caminho && (p.status === "pronto" || p.entrega === "generica");
}

/**
 * Pedidos do dono do e-mail (sessão do login), mais recentes primeiro. O site acessa o banco
 * pelo servidor; o filtro por e-mail aqui é o que garante que cada cliente só vê o que é dele
 * (as políticas de RLS da migração 0004 repetem a regra para o acesso pela API do Supabase).
 */
export async function listarPedidosDoEmail(sql: Sql, email: string): Promise<PedidoDoCliente[]> {
  return sql<PedidoDoCliente[]>`
    select p.id, p.nome_crianca, p.status, p.video_caminho, p.criado_em, p.entrega, p.escolha_cliente
    from pedidos p join clientes c on c.id = p.cliente_id
    where lower(c.email) = ${email.trim().toLowerCase()} and p.status <> 'aguardando_pagamento' and p.status <> 'expirado'
    order by p.criado_em desc
    limit 50`;
}

/** Um pedido, só se pertencer ao e-mail; null caso contrário (não revela se existe). */
export async function buscarPedidoDoEmail(sql: Sql, id: string, email: string): Promise<PedidoDoCliente | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [p] = await sql<PedidoDoCliente[]>`
    select p.id, p.nome_crianca, p.status, p.video_caminho, p.criado_em, p.entrega, p.escolha_cliente
    from pedidos p join clientes c on c.id = p.cliente_id
    where p.id = ${id} and lower(c.email) = ${email.trim().toLowerCase()}`;
  return p ?? null;
}

/**
 * D-007: escolha do cliente diante do vídeo genérico (reenvio com o nome ou reembolso).
 * Só o dono do e-mail, só uma vez e só em pedido entregue com o vídeo genérico. Gera aviso ao dono.
 */
export async function registrarEscolhaCliente(
  sql: postgres.Sql,
  a: { pedidoId: string; email: string; escolha: "reenvio" | "reembolso" },
): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(a.pedidoId) || !["reenvio", "reembolso"].includes(a.escolha)) return false;
  return sql.begin(async (tx) => {
    const r = await tx`
      update pedidos p set escolha_cliente = ${a.escolha}, escolha_em = now(), atualizado_em = now()
      from clientes c
      where p.id = ${a.pedidoId} and c.id = p.cliente_id and lower(c.email) = ${a.email.trim().toLowerCase()}
        and p.entrega = 'generica' and p.escolha_cliente is null
      returning p.id`;
    if (r.length !== 1) return false;
    await registrarAviso(tx, a.pedidoId, "dono_escolha_cliente", a.escolha);
    return true;
  });
}

/** Registra uma notificação recebida. false = já tinha sido recebida (reentrega do provedor). */
export async function registrarEvento(sql: Sql, provedor: string, idNotificacao: string, idPagamento: string, payload: unknown): Promise<boolean> {
  const r = await sql`
    insert into eventos_pagamento (provedor, id_externo, id_pagamento, payload)
    values (${provedor}, ${idNotificacao}, ${idPagamento}, ${sql.json(payload as postgres.JSONValue)})
    on conflict (provedor, id_externo) do nothing
    returning id`;
  return r.length === 1;
}

export async function anotarResultadoEvento(sql: Sql, provedor: string, idNotificacao: string, resultado: string): Promise<void> {
  await sql`update eventos_pagamento set resultado = ${resultado} where provedor = ${provedor} and id_externo = ${idNotificacao}`;
}

export type ResultadoConfirmacao = "confirmado" | "ja_processado" | "nao_encontrado" | "valor_divergente";

/**
 * Confirma um pagamento APROVADO, já verificado na API do provedor.
 * Idempotente e seguro sob concorrência (select ... for update).
 */
export async function confirmarPagamento(
  sql: postgres.Sql,
  a: { pedidoId: string; provedor: string; idExterno: string; valorCentavos: number },
): Promise<ResultadoConfirmacao> {
  if (!/^[0-9a-f-]{36}$/i.test(a.pedidoId)) return "nao_encontrado";
  return sql.begin(async (tx) => {
    const [p] = await tx<{ status: StatusPedido; valor_centavos: number; pix_provedor: string | null; pix_txid: string | null }[]>`
      select status, valor_centavos, pix_provedor, pix_txid from pedidos where id = ${a.pedidoId} for update`;
    if (!p || p.pix_provedor !== a.provedor || p.pix_txid !== a.idExterno) return "nao_encontrado";
    if (p.status !== "aguardando_pagamento" && p.status !== "expirado") return "ja_processado";
    if (p.valor_centavos !== a.valorCentavos) {
      await tx`update pedidos set erro_motivo = ${`valor pago ${a.valorCentavos} ≠ valor do pedido ${p.valor_centavos}`}, atualizado_em = now() where id = ${a.pedidoId}`;
      return "valor_divergente";
    }
    await tx`update pedidos set status = 'na_fila', pago_em = now(), erro_motivo = null, atualizado_em = now() where id = ${a.pedidoId}`;
    await tx`insert into jobs_render (pedido_id) values (${a.pedidoId})`;
    await tx`select pg_notify('jobs_render', ${a.pedidoId})`;
    return "confirmado";
  });
}

/** Limita a conciliação ativa (consulta ao provedor) a uma vez a cada 15 s por pedido. */
export async function reservarConsulta(sql: Sql, pedidoId: string): Promise<boolean> {
  const r = await sql`
    update pedidos set pix_consultado_em = now()
    where id = ${pedidoId} and (pix_consultado_em is null or pix_consultado_em < now() - interval '15 seconds')
    returning id`;
  return r.length === 1;
}

/** Marca como expirados os Pix vencidos há mais de 10 min (margem para webhook atrasado). */
export async function expirarPedidos(sql: Sql): Promise<number> {
  const r = await sql`
    update pedidos set status = 'expirado', atualizado_em = now()
    where status = 'aguardando_pagamento' and pix_expira_em < now() - interval '10 minutes'
    returning id`;
  return r.length;
}
