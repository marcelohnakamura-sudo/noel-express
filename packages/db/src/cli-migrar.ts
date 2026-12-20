import { join } from "node:path";
import { criarConexao } from "./index";
import { migrar } from "./migrar";

try {
  process.loadEnvFile(join(import.meta.dirname, "../../../.env"));
} catch {}
const sql = criarConexao();
const feitas = await migrar(sql);
console.log(feitas.length ? `migrações aplicadas: ${feitas.join(", ")}` : "banco já está atualizado");
await sql.end();
