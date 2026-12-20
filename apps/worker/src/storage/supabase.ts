/**
 * Storage no Supabase (D-005): bucket PRIVADO, acessado pela API REST do Storage com a chave
 * service_role (só no worker e no servidor do site; nunca no navegador).
 *
 * Endpoints usados (conferir na implantação — a documentação do Supabase não pôde ser lida
 * desta sessão; ver docs/deploy.md, "Divergências a validar"):
 *   POST {url}/storage/v1/object/{bucket}/{caminho}               upload (x-upsert: true)
 *   GET  {url}/storage/v1/object/authenticated/{bucket}/{caminho}  download
 *   POST {url}/storage/v1/object/list/{bucket}                     listagem (existência + eTag)
 *   POST {url}/storage/v1/object/sign/{bucket}/{caminho}           link assinado temporário
 *
 * Cache: arquivos de `roteiros/` (master, stems, trilha) são grandes e iguais para todos os
 * pedidos. Ficam em CACHE_PASTA (padrão /tmp/noel-cache) enquanto a instância do Cloud Run
 * estiver quente; por pedido só descem os clipes de nome e sobe o MP4 final. A chave do cache
 * inclui o eTag do objeto, então trocar o master no bucket invalida a cópia antiga.
 */
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createHash } from "node:crypto";
import type { Storage } from "./index";

export interface OpcoesSupabase {
  url: string;
  chaveServico: string;
  bucket: string;
  pastaCache?: string;
  /** Prefixos cujos arquivos são cacheados na instância. */
  prefixosCache?: string[];
  fetch?: typeof fetch;
}

interface InfoObjeto {
  eTag: string;
  tamanho: number;
}

export class StorageSupabase implements Storage {
  private readonly base: string;
  private readonly f: typeof fetch;
  private readonly pastaCache: string;
  private readonly prefixosCache: string[];
  private readonly baixando = new Map<string, Promise<string>>();

  constructor(private readonly o: OpcoesSupabase) {
    this.base = o.url.replace(/\/+$/, "") + "/storage/v1";
    this.f = o.fetch ?? fetch;
    this.pastaCache = o.pastaCache ?? "/tmp/noel-cache";
    this.prefixosCache = o.prefixosCache ?? ["roteiros/"];
  }

  private cabecalhos(extra: Record<string, string> = {}) {
    return { authorization: `Bearer ${this.o.chaveServico}`, apikey: this.o.chaveServico, ...extra };
  }

  private caminhoSeguro(caminho: string): string {
    if (!caminho || caminho.startsWith("/") || caminho.split("/").some((p) => p === ".." || p === ""))
      throw new Error(`caminho inválido no storage: ${caminho}`);
    return caminho.split("/").map(encodeURIComponent).join("/");
  }

  /** Lê eTag e tamanho listando a pasta do objeto (null se não existir). */
  async info(caminho: string): Promise<InfoObjeto | null> {
    this.caminhoSeguro(caminho);
    const pasta = dirname(caminho) === "." ? "" : dirname(caminho);
    const nome = basename(caminho);
    const r = await this.f(`${this.base}/object/list/${this.o.bucket}`, {
      method: "POST",
      headers: this.cabecalhos({ "content-type": "application/json" }),
      body: JSON.stringify({ prefix: pasta, search: nome, limit: 100, offset: 0 }),
    });
    if (!r.ok) throw new Error(`storage: listagem falhou (${r.status}) em ${pasta || "/"}`);
    const itens = (await r.json()) as { name: string; id?: string | null; metadata?: { eTag?: string; size?: number } | null }[];
    const item = itens.find((i) => i.name === nome && i.id !== null && i.metadata);
    if (!item) return null;
    return { eTag: String(item.metadata?.eTag ?? "").replace(/"/g, ""), tamanho: Number(item.metadata?.size ?? 0) };
  }

  async existe(caminho: string): Promise<boolean> {
    return (await this.info(caminho)) !== null;
  }

  async paraLocal(caminho: string, pastaTemp: string): Promise<string> {
    if (!this.prefixosCache.some((p) => caminho.startsWith(p))) {
      const destino = join(pastaTemp, "storage", caminho);
      await this.baixar(caminho, destino);
      return destino;
    }
    const info = await this.info(caminho);
    if (!info) throw new Error(`não encontrado no storage: ${caminho}`);
    const chave = createHash("sha256").update(`${caminho}\n${info.eTag}`).digest("hex").slice(0, 16);
    const destino = join(this.pastaCache, `${chave}-${basename(caminho)}`);
    const pronto = await stat(destino).then((s) => s.size === info.tamanho || info.tamanho === 0, () => false);
    if (pronto) return destino;
    // Dois jobs pedindo o mesmo master ao mesmo tempo baixam uma vez só.
    let p = this.baixando.get(destino);
    if (!p) {
      p = this.baixar(caminho, destino).then(() => destino).finally(() => this.baixando.delete(destino));
      this.baixando.set(destino, p);
    }
    return p;
  }

  private async baixar(caminho: string, destino: string): Promise<void> {
    const r = await this.f(`${this.base}/object/authenticated/${this.o.bucket}/${this.caminhoSeguro(caminho)}`, {
      headers: this.cabecalhos(),
    });
    if (r.status === 404 || r.status === 400) throw new Error(`não encontrado no storage: ${caminho}`);
    if (!r.ok || !r.body) throw new Error(`storage: download falhou (${r.status}) em ${caminho}`);
    await mkdir(dirname(destino), { recursive: true });
    const parcial = `${destino}.parcial-${process.pid}`;
    try {
      await pipeline(Readable.fromWeb(r.body as never), createWriteStream(parcial));
      await rename(parcial, destino); // nunca deixa arquivo pela metade no cache
    } catch (e) {
      await rm(parcial, { force: true });
      throw e;
    }
  }

  async salvar(arquivoLocal: string, caminho: string): Promise<void> {
    const { size } = await stat(arquivoLocal);
    const r = await this.f(`${this.base}/object/${this.o.bucket}/${this.caminhoSeguro(caminho)}`, {
      method: "POST",
      headers: this.cabecalhos({
        "content-type": tipoConteudo(caminho),
        "content-length": String(size),
        "x-upsert": "true",
        "cache-control": "max-age=3600",
      }),
      body: Readable.toWeb(createReadStream(arquivoLocal)) as never,
      duplex: "half",
    } as RequestInit);
    if (!r.ok) throw new Error(`storage: upload falhou (${r.status}) em ${caminho}: ${(await r.text()).slice(0, 200)}`);
  }

  /** Link temporário (o bucket é privado). O site usa o mesmo endpoint para "meus vídeos". */
  async linkAssinado(caminho: string, segundos: number): Promise<string> {
    const r = await this.f(`${this.base}/object/sign/${this.o.bucket}/${this.caminhoSeguro(caminho)}`, {
      method: "POST",
      headers: this.cabecalhos({ "content-type": "application/json" }),
      body: JSON.stringify({ expiresIn: segundos }),
    });
    if (!r.ok) throw new Error(`storage: assinatura falhou (${r.status}) em ${caminho}`);
    const { signedURL } = (await r.json()) as { signedURL: string };
    return `${this.base}${signedURL.startsWith("/") ? "" : "/"}${signedURL}`;
  }
}

function tipoConteudo(caminho: string): string {
  if (caminho.endsWith(".mp4")) return "video/mp4";
  if (caminho.endsWith(".wav")) return "audio/wav";
  if (caminho.endsWith(".mp3")) return "audio/mpeg";
  if (caminho.endsWith(".json")) return "application/json";
  return "application/octet-stream";
}
