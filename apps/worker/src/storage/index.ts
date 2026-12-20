/**
 * Storage de objetos. Caminhos são relativos ("roteiros/v1/master.mp4").
 * - "disco": pasta local (desenvolvimento), sem conta em nada.
 * - "supabase": bucket privado do Supabase Storage (D-005), com cache dos arquivos de roteiro
 *   na instância do Cloud Run. Ver ./supabase.ts.
 */
import { copyFile, mkdir, rename, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { StorageSupabase } from "./supabase";

export interface Storage {
  existe(caminho: string): Promise<boolean>;
  /** Devolve um caminho local legível para o objeto (no disco, o próprio arquivo; no Supabase, uma cópia baixada). */
  paraLocal(caminho: string, pastaTemp: string): Promise<string>;
  /** Grava um arquivo local no storage. */
  salvar(arquivoLocal: string, caminho: string): Promise<void>;
}

export class StorageDisco implements Storage {
  constructor(readonly raiz: string) {}

  private absoluto(caminho: string): string {
    const abs = resolve(this.raiz, caminho);
    if (!abs.startsWith(resolve(this.raiz))) throw new Error(`caminho fora do storage: ${caminho}`);
    return abs;
  }

  async existe(caminho: string): Promise<boolean> {
    return stat(this.absoluto(caminho)).then(() => true, () => false);
  }

  async paraLocal(caminho: string): Promise<string> {
    const abs = this.absoluto(caminho);
    if (!(await this.existe(caminho))) throw new Error(`não encontrado no storage: ${caminho}`);
    return abs;
  }

  async salvar(arquivoLocal: string, caminho: string): Promise<void> {
    const destino = this.absoluto(caminho);
    await mkdir(dirname(destino), { recursive: true });
    if (resolve(arquivoLocal) === destino) return;
    // Copia para um temporário e renomeia: quem lê ao mesmo tempo nunca vê arquivo pela metade.
    const parcial = `${destino}.parcial-${process.pid}-${Date.now()}`;
    await copyFile(arquivoLocal, parcial);
    await rename(parcial, destino);
  }
}

export function criarStorage(env = process.env): Storage {
  const provedor = env.STORAGE_PROVEDOR ?? "disco";
  if (provedor === "disco") return new StorageDisco(resolve(env.STORAGE_PASTA_LOCAL ?? join(raizDoRepo(), ".render/storage")));
  if (provedor === "supabase") {
    const url = env.SUPABASE_URL;
    const chave = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !chave) throw new Error("STORAGE_PROVEDOR=supabase exige SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY");
    return new StorageSupabase({
      url,
      chaveServico: chave,
      bucket: env.STORAGE_BUCKET ?? "noel",
      pastaCache: env.CACHE_PASTA ?? "/tmp/noel-cache",
    });
  }
  throw new Error(`STORAGE_PROVEDOR "${provedor}" desconhecido (use "disco" ou "supabase")`);
}

/** Raiz do monorepo (este arquivo fica em apps/worker/src/storage). */
export function raizDoRepo(): string {
  return resolve(import.meta.dirname, "../../../..");
}
