/**
 * Storage de objetos. Caminhos são relativos ("roteiros/v1/master.mp4").
 * - "disco": pasta local (desenvolvimento), sem conta em nada.
 * - "s3": API S3-compatível (R2/S3/B2) — implementado no go-live (E8), quando a hospedagem estiver decidida.
 */
import { copyFile, mkdir, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

export interface Storage {
  existe(caminho: string): Promise<boolean>;
  /** Devolve um caminho local legível para o objeto (no disco, o próprio arquivo; no S3, uma cópia baixada). */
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
    if (resolve(arquivoLocal) !== destino) await copyFile(arquivoLocal, destino);
  }
}

export function criarStorage(env = process.env): Storage {
  const provedor = env.STORAGE_PROVEDOR ?? "disco";
  if (provedor === "disco") return new StorageDisco(resolve(env.STORAGE_PASTA_LOCAL ?? join(raizDoRepo(), ".render/storage")));
  throw new Error(`STORAGE_PROVEDOR "${provedor}" ainda não implementado (S3 entra no go-live, E8)`);
}

/** Raiz do monorepo (este arquivo fica em apps/worker/src/storage). */
export function raizDoRepo(): string {
  return resolve(import.meta.dirname, "../../../..");
}
