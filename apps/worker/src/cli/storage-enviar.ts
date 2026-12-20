/**
 * Copia arquivos do storage local (.render/storage) para o bucket privado do Supabase (D-005):
 * master, stems e trilha do roteiro e o banco de nomes pré-aquecido. Feito para o dono rodar
 * no Mac, depois de criar o projeto (docs/deploy.md, passo 1.6). Não cria conta nem bucket.
 *
 *   pnpm --filter @noel/worker storage:enviar roteiros/v1 tts-cache [--simular]
 *
 * Precisa de SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e STORAGE_BUCKET no .env.
 * Pula o que já está no bucket com o mesmo tamanho; pode ser interrompido e retomado.
 */
import "../env";
import { readdir, stat } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { raizDoRepo } from "../storage";
import { StorageSupabase } from "../storage/supabase";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { simular: { type: "boolean", default: false } } });
if (positionals.length === 0) {
  console.error("uso: storage:enviar <prefixo> [<prefixo>...] [--simular]   ex.: roteiros/v1 tts-cache");
  process.exit(2);
}

const raiz = resolve(process.env.STORAGE_PASTA_LOCAL ?? join(raizDoRepo(), ".render/storage"));
const url = process.env.SUPABASE_URL;
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!values.simular && (!url || !chave)) {
  console.error("defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env (ou rode com --simular)");
  process.exit(2);
}
const destino = values.simular ? null : new StorageSupabase({ url: url!, chaveServico: chave!, bucket: process.env.STORAGE_BUCKET ?? "noel" });

async function* arquivos(pasta: string): AsyncGenerator<string> {
  for (const e of await readdir(pasta, { withFileTypes: true }).catch(() => [])) {
    const p = join(pasta, e.name);
    if (e.isDirectory()) yield* arquivos(p);
    else if (e.isFile() && !e.name.startsWith(".")) yield p;
  }
}

const total = { enviados: 0, pulados: 0, bytes: 0 };
for (const prefixo of positionals) {
  const pasta = resolve(raiz, prefixo);
  if (!pasta.startsWith(raiz + sep)) throw new Error(`prefixo fora do storage: ${prefixo}`);
  for await (const arquivo of arquivos(pasta)) {
    const caminho = relative(raiz, arquivo).split(sep).join("/");
    const { size } = await stat(arquivo);
    const remoto = destino ? await destino.info(caminho) : null;
    if (remoto && remoto.tamanho === size) {
      total.pulados++;
      continue;
    }
    if (size > 50 * 1024 * 1024) console.warn(`aviso: ${caminho} tem ${(size / 1048576).toFixed(0)} MB (confira o limite por arquivo do plano; docs/deploy.md)`);
    if (destino) await destino.salvar(arquivo, caminho);
    total.enviados++;
    total.bytes += size;
    console.log(`${values.simular ? "[simular] " : ""}${caminho} (${(size / 1048576).toFixed(1)} MB)`);
  }
}
console.log(JSON.stringify({ ...total, mb: Math.round(total.bytes / 1048576), simulado: values.simular }));
