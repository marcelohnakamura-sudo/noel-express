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
}

export async function pegarProximoJob(sql: postgres.Sql, workerId: string): Promise<JobRender | null> {
  return sql.begin(async (tx) => {
    const [j] = await tx<{ id: number; pedido_id: string; tentativas: number }[]>`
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
      returning j.id, j.pedido_id, j.tentativas`;
    if (!j) return null;
    const [p] = await tx<{ nome_crianca: string; presenteador: string | null; roteiro_versao: string }[]>`
      update pedidos set status = 'renderizando', atualizado_em = now() where id = ${j.pedido_id}
      returning nome_crianca, presenteador, roteiro_versao`;
    return {
      jobId: j.id, pedidoId: j.pedido_id, tentativas: j.tentativas,
      nomeCrianca: p!.nome_crianca, presenteador: p!.presenteador, roteiroVersao: p!.roteiro_versao,
    };
  });
}

export async function concluirJob(
  sql: postgres.Sql,
  job: Pick<JobRender, "jobId" | "pedidoId">,
  r: { videoCaminho: string; duracaoMs: number; tempoMs: number },
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`update jobs_render set concluido_em = now(), travado_por = null, ultimo_erro = null where id = ${job.jobId}`;
    await tx`
      update pedidos set status = 'pronto', video_caminho = ${r.videoCaminho}, video_duracao_ms = ${r.duracaoMs},
        render_tempo_ms = ${r.tempoMs}, erro_motivo = null, atualizado_em = now()
      where id = ${job.pedidoId}`;
  });
}

/** Falha: reagenda com espera crescente (30 s, 2 min, 8 min…) ou, esgotadas as tentativas, marca erro. */
export async function falharJob(
  sql: postgres.Sql,
  job: Pick<JobRender, "jobId" | "pedidoId" | "tentativas">,
  erro: string,
  maxTentativas = MAX_TENTATIVAS,
): Promise<"reagendado" | "erro"> {
  const msg = erro.slice(0, 2000);
  return sql.begin(async (tx) => {
    if (job.tentativas >= maxTentativas) {
      await tx`update jobs_render set concluido_em = now(), travado_por = null, ultimo_erro = ${msg} where id = ${job.jobId}`;
      await tx`update pedidos set status = 'erro', erro_motivo = ${msg}, atualizado_em = now() where id = ${job.pedidoId}`;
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

/** "Renderizar de novo" (painel): cria um job novo se não houver um aberto. */
export async function reenfileirar(sql: postgres.Sql, pedidoId: string): Promise<boolean> {
  return sql.begin(async (tx) => {
    const [p] = await tx<{ status: string }[]>`select status from pedidos where id = ${pedidoId} for update`;
    if (!p || !["pronto", "erro"].includes(p.status)) return false;
    await tx`insert into jobs_render (pedido_id) values (${pedidoId})`;
    await tx`update pedidos set status = 'na_fila', erro_motivo = null, atualizado_em = now() where id = ${pedidoId}`;
    await tx`select pg_notify(${CANAL_FILA}, ${pedidoId})`;
    return true;
  });
}
