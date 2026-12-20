import postgres from "postgres";

/** Cliente Postgres compartilhado entre web e worker. */
export function criarConexao(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL não definida (veja .env.example)");
  return postgres(url, { max: 5 });
}

export type Conexao = ReturnType<typeof criarConexao>;
