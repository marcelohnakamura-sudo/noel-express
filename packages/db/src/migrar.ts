import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type postgres from "postgres";

const PASTA = join(import.meta.dirname, "..", "migrations");

/** Aplica, em ordem e uma única vez, os arquivos de migrations/. Devolve os aplicados agora. */
export async function migrar(sql: postgres.Sql): Promise<string[]> {
  await sql`create table if not exists migracoes (nome text primary key, aplicada_em timestamptz not null default now())`;
  const feitas = new Set((await sql<{ nome: string }[]>`select nome from migracoes`).map((m) => m.nome));
  const arquivos = (await readdir(PASTA)).filter((a) => a.endsWith(".sql")).sort();
  const aplicadas: string[] = [];
  for (const arquivo of arquivos) {
    if (feitas.has(arquivo)) continue;
    const conteudo = await readFile(join(PASTA, arquivo), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(conteudo);
      await tx`insert into migracoes (nome) values (${arquivo})`;
    });
    aplicadas.push(arquivo);
  }
  return aplicadas;
}
