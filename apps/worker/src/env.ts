/** Carrega o .env da raiz do repo, se existir (importar antes de tudo nos pontos de entrada). */
import { join } from "node:path";
import { raizDoRepo } from "./storage";

try {
  process.loadEnvFile(join(raizDoRepo(), ".env"));
} catch {
  // sem .env: valem os padrões locais (provedores "falso" e storage em disco)
}
