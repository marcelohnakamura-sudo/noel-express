/**
 * Trava entre instâncias do worker (D-006): dois pedidos simultâneos com o mesmo nome novo,
 * em instâncias diferentes do Cloud Run, geram o áudio UMA vez só.
 *
 * Usa advisory lock de SESSÃO numa conexão reservada (não segura transação aberta durante a
 * geração, que leva dezenas de segundos). Se o processo morrer, a conexão cai e o Postgres
 * solta a trava sozinho. Exige conexão em modo sessão (porta 5432 do pooler do Supabase, que é
 * a do worker; docs/deploy.md). No modo transação (6543) a trava não é confiável.
 */
import type postgres from "postgres";

export type Trava = <T>(chave: string, fn: () => Promise<T>) => Promise<T>;

export function travaPostgres(sql: postgres.Sql, esperaMaxMs = 10 * 60_000): Trava {
  return async <T>(chave: string, fn: () => Promise<T>): Promise<T> => {
    const conexao = await sql.reserve();
    try {
      await conexao`select set_config('lock_timeout', ${`${esperaMaxMs}ms`}, false)`;
      await conexao`select pg_advisory_lock(hashtextextended(${chave}, 0))`;
      try {
        return await fn();
      } finally {
        await conexao`select pg_advisory_unlock(hashtextextended(${chave}, 0))`.catch(() => {});
      }
    } finally {
      conexao.release();
    }
  };
}
