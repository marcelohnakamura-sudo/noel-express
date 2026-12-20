/**
 * Fila de renderização no próprio Postgres (docs/plano-de-trabalho.md, §1).
 * FOR UPDATE SKIP LOCKED: vários workers, nunca o mesmo job em dois.
 * Job travado há mais de 20 min (worker morreu) volta a ficar disponível. 20 min > tempo-limite
 * do Cloud Run (15 min, D-005): um render vivo nunca é pego por outra instância.
 */
import type postgres from "postgres";

export const MAX_TENTATIVAS = 3;
export const CANAL_FILA = "jobs_render";

export interface JobRender {
  jobId: number;
  pedidoId: string;
  tentativas: number;
  nomeCrianca: string;
  presenteador: string | null;
  roteiroVersao: string;
  /** D-007: vídeo genérico (último recurso), sem nenhum nome. */
  generico: boolean;
}

/** Prazo de resgate manual antes do vídeo genérico automático (D-007). 0 = só manual. */
export const RESGATE_PRAZO_MIN_PADRAO = 120;

export type TipoAviso = "dono_pedido_erro" | "cliente_video_generico" | "dono_escolha_cliente" | "cliente_video_com_nome";

type Tx = postgres.Sql | postgres.TransactionSql;

/** Entra na fila de avisos (D-007). O envio por e-mail ainda depende do provedor (plano §5.7). */
export async function registrarAviso(sql: Tx, pedidoId: string, tipo: TipoAviso, detalhe: string | null = null): Promise<void> {
  await sql`insert into avisos (pedido_id, tipo, detalhe) values (${pedidoId}, ${tipo}, ${detalhe && detalhe.slice(0, 500)})`;
}

export async function pegarProximoJob(sql: postgres.Sql, workerId: string): Promise<JobRender | null> {
  return sql.begin(async (tx) => {
    const [j] = await tx<{ id: number; pedido_id: string; tentativas: number; generico: boolean }[]>`
      with prox as (
        select id from jobs_render
        where concluido_em is null
          and proxima_tentativa_em <= now()
          and (travado_em is null or travado_em < now() - interval '20 minutes')
        order by proxima_tentativa_em, id
        for update skip locked
        limit 1
      )
      update jobs_render j set travado_por = ${workerId}, travado_em = now(), tentativas = j.tentativas + 1
      from prox where j.id = prox.id
      returning j.id, j.pedido_id, j.tentativas, j.generico`;
    if (!j) return null;
    const [p] = await tx<{ nome_crianca: string; presenteador: string | null; roteiro_versao: string }[]>`
      update pedidos set status = 'renderizando', atualizado_em = now() where id = ${j.pedido_id}
      returning nome_crianca, presenteador, roteiro_versao`;
    return {
      jobId: j.id, pedidoId: j.pedido_id, tentativas: j.tentativas,
      nomeCrianca: p!.nome_crianca, presenteador: p!.presenteador, roteiroVersao: p!.roteiro_versao,
      generico: j.generico,
    };
  });
}

export async function concluirJob(
  sql: postgres.Sql,
  job: Pick<JobRender, "jobId" | "pedidoId"> & { generico?: boolean },
  r: { videoCaminho: string; duracaoMs: number; tempoMs: number },
): Promise<void> {
  const entrega = job.generico ? "generica" : "personalizada";
  await sql.begin(async (tx) => {
    await tx`update jobs_render set concluido_em = now(), travado_por = null, ultimo_erro = null where id = ${job.jobId}`;
    const [antes] = await tx<{ entrega: string }[]>`select entrega from pedidos where id = ${job.pedidoId} for update`;
    await tx`
      update pedidos set status = 'pronto', video_caminho = ${r.videoCaminho}, video_duracao_ms = ${r.duracaoMs},
        render_tempo_ms = ${r.tempoMs}, erro_motivo = null, erro_em = null, entrega = ${entrega}, atualizado_em = now()
      where id = ${job.pedidoId}`;
    // D-007: o cliente é avisado do vídeo genérico e, depois do resgate, do vídeo com o nome.
    if (job.generico) await registrarAviso(tx, job.pedidoId, "cliente_video_generico");
    else if (antes?.entrega === "generica") await registrarAviso(tx, job.pedidoId, "cliente_video_com_nome");
  });
}

/**
 * Falha: reagenda com espera crescente (30 s, 2 min, 8 min…) ou, esgotadas as tentativas, marca erro.
 * `definitivo`: falha que se repetiria igual (ex.: nome longo demais, D-007) vai direto para erro.
 * Ao entrar em erro, começa o prazo de resgate e entra um aviso ao dono (D-007).
 */
export async function falharJob(
  sql: postgres.Sql,
  job: Pick<JobRender, "jobId" | "pedidoId" | "tentativas">,
  erro: string,
  maxTentativas = MAX_TENTATIVAS,
  opcoes: { definitivo?: boolean } = {},
): Promise<"reagendado" | "erro"> {
  const msg = erro.slice(0, 2000);
  return sql.begin(async (tx) => {
    if (opcoes.definitivo || job.tentativas >= maxTentativas) {
      await tx`update jobs_render set concluido_em = now(), travado_por = null, ultimo_erro = ${msg} where id = ${job.jobId}`;
      await tx`update pedidos set status = 'erro', erro_motivo = ${msg}, erro_em = now(), atualizado_em = now() where id = ${job.pedidoId}`;
      await registrarAviso(tx, job.pedidoId, "dono_pedido_erro", msg);
      return "erro";
    }
    const esperaS = 30 * 4 ** (job.tentativas - 1);
    await tx`
      update jobs_render set travado_por = null, travado_em = null, ultimo_erro = ${msg},
        proxima_tentativa_em = now() + make_interval(secs => ${esperaS})
      where id = ${job.jobId}`;
    await tx`update pedidos set status = 'na_fila', atualizado_em = now() where id = ${job.pedidoId}`;
    return "reagendado";
  });
}

/**
 * "Renderizar de novo" (painel; resgate da D-007): cria um job novo se não houver um aberto.
 * `generico`: entrega o vídeo genérico (último recurso, D-007); só para pedido em erro.
 */
export async function reenfileirar(sql: postgres.Sql, pedidoId: string, opcoes: { generico?: boolean } = {}): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(pedidoId)) return false;
  const generico = opcoes.generico === true;
  return sql.begin(async (tx) => {
    const [p] = await tx<{ status: string }[]>`select status from pedidos where id = ${pedidoId} for update`;
    if (!p || !(generico ? ["erro"] : ["pronto", "erro"]).includes(p.status)) return false;
    await tx`insert into jobs_render (pedido_id, generico) values (${pedidoId}, ${generico})`;
    // erro_motivo fica no vídeo genérico (histórico do porquê); some quando o vídeo sair.
    await tx`update pedidos set status = 'na_fila', atualizado_em = now() where id = ${pedidoId}`;
    await tx`select pg_notify(${CANAL_FILA}, ${pedidoId})`;
    return true;
  });
}

/**
 * D-007, passo 4: pedidos em erro há mais que o prazo de resgate recebem o vídeo genérico.
 * Uma vez só por pedido: se o genérico também falhar, o pedido fica em erro para o dono.
 * prazoMin <= 0 desliga (genérico só manual). Devolve os pedidos agendados.
 */
export async function agendarGenericosVencidos(sql: postgres.Sql, prazoMin = RESGATE_PRAZO_MIN_PADRAO): Promise<string[]> {
  if (!(prazoMin > 0)) return [];
  return sql.begin(async (tx) => {
    const alvos = await tx<{ id: string }[]>`
      select p.id from pedidos p
      where p.status = 'erro' and p.pago_em is not null
        and p.erro_em < now() - make_interval(mins => ${prazoMin})
        and not exists (select 1 from jobs_render j where j.pedido_id = p.id and j.generico)
      order by p.erro_em
      for update skip locked
      limit 50`;
    for (const { id } of alvos) {
      await tx`insert into jobs_render (pedido_id, generico) values (${id}, true)`;
      await tx`update pedidos set status = 'na_fila', atualizado_em = now() where id = ${id}`;
      await tx`select pg_notify(${CANAL_FILA}, ${id})`;
    }
    return alvos.map((a) => a.id);
  });
}

/** Pedidos que pedem atenção do dono (D-007): em erro, ou entregues com o vídeo genérico. */
export interface PedidoParaResgate {
  id: string;
  status: string;
  entrega: "personalizada" | "generica";
  pago_em: Date | null;
  erro_em: Date | null;
  erro_motivo: string | null;
  escolha_cliente: "reenvio" | "reembolso" | null;
  generico_tentado: boolean;
  avisos_pendentes: number;
}

export async function listarParaResgate(sql: Tx): Promise<PedidoParaResgate[]> {
  return sql<PedidoParaResgate[]>`
    select p.id, p.status, p.entrega, p.pago_em, p.erro_em, p.erro_motivo, p.escolha_cliente,
      exists (select 1 from jobs_render j where j.pedido_id = p.id and j.generico) as generico_tentado,
      (select count(*)::int from avisos a where a.pedido_id = p.id and a.enviado_em is null) as avisos_pendentes
    from pedidos p
    where p.status = 'erro' or p.entrega = 'generica'
    order by coalesce(p.erro_em, p.atualizado_em)
    limit 200`;
}

/** Avisos ainda não enviados (para o envio por e-mail, quando houver provedor). */
export async function avisosPendentes(sql: Tx): Promise<{ id: number; pedido_id: string; tipo: TipoAviso; detalhe: string | null; criado_em: Date }[]> {
  return sql`select id, pedido_id, tipo, detalhe, criado_em from avisos where enviado_em is null order by id limit 500`;
}

export async function marcarAvisoEnviado(sql: Tx, id: number): Promise<void> {
  await sql`update avisos set enviado_em = now() where id = ${id} and enviado_em is null`;
}
