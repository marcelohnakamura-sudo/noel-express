/**
 * Índice do cache de TTS (os áudios em si ficam no storage).
 * Registro idempotente: a chave é o caminho no storage, que já inclui a voz.
 */
import type postgres from "postgres";

export interface RegistroCacheTTS {
  /** Caminho no storage (determinístico: voz + roteiro + slot + texto). */
  caminho: string;
  vozHash: string;
  roteiroVersao: string;
  slotId: string;
  campo: string;
  nomeChave: string | null;
  texto: string;
  origem: "pre_aquecido" | "sob_demanda";
}

/** true = registro novo; false = já existia. */
export async function registrarCacheTTS(sql: postgres.Sql, r: RegistroCacheTTS): Promise<boolean> {
  const linhas = await sql`
    insert into tts_cache (chave, voz_hash, roteiro_versao, slot_id, campo, nome_chave, texto, caminho, origem)
    values (${r.caminho}, ${r.vozHash}, ${r.roteiroVersao}, ${r.slotId}, ${r.campo}, ${r.nomeChave}, ${r.texto}, ${r.caminho}, ${r.origem})
    on conflict (chave) do nothing
    returning chave`;
  return linhas.length === 1;
}

/** Quantos nomes distintos cada voz tem no cache (relatório do banco inicial). */
export async function resumoCacheTTS(sql: postgres.Sql): Promise<{ voz_hash: string; origem: string; nomes: number; audios: number }[]> {
  return sql`
    select voz_hash, origem, count(distinct nome_chave)::int as nomes, count(*)::int as audios
    from tts_cache group by voz_hash, origem order by voz_hash, origem`;
}
