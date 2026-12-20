import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { StorageSupabase } from "./supabase";

/** Servidor falso que imita o Storage do Supabase o suficiente para o adaptador. */
async function servidorFalso() {
  const objetos = new Map<string, { corpo: Buffer; eTag: string }>();
  const chamadas: string[] = [];
  const srv = createServer(async (req, res) => {
    const partes: Buffer[] = [];
    for await (const p of req) partes.push(p as Buffer);
    const corpo = Buffer.concat(partes);
    const url = decodeURIComponent(req.url ?? "");
    chamadas.push(`${req.method} ${url}`);
    if (req.headers.authorization !== "Bearer chave-servico") return res.writeHead(401).end();
    let m: RegExpMatchArray | null;
    if (req.method === "POST" && (m = url.match(/^\/storage\/v1\/object\/list\/b$/))) {
      const { prefix, search } = JSON.parse(corpo.toString());
      const chave = prefix ? `${prefix}/${search}` : search;
      const o = objetos.get(chave);
      return res.end(JSON.stringify(o ? [{ name: search, id: "x", metadata: { eTag: `"${o.eTag}"`, size: o.corpo.length } }] : []));
    }
    if (req.method === "POST" && (m = url.match(/^\/storage\/v1\/object\/sign\/b\/(.+)$/))) {
      return res.end(JSON.stringify({ signedURL: `/object/sign/b/${m[1]}?token=abc` }));
    }
    if (req.method === "POST" && (m = url.match(/^\/storage\/v1\/object\/b\/(.+)$/))) {
      objetos.set(m[1]!, { corpo, eTag: `e${objetos.size + 1}-${corpo.length}` });
      return res.end("{}");
    }
    if (req.method === "GET" && (m = url.match(/^\/storage\/v1\/object\/authenticated\/b\/(.+)$/))) {
      const o = objetos.get(m[1]!);
      return o ? res.end(o.corpo) : res.writeHead(404).end();
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const { port } = srv.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, objetos, chamadas, fechar: () => srv.close() };
}

test("StorageSupabase: sobe, confere, baixa, cacheia o master e assina link", async () => {
  const falso = await servidorFalso();
  const pasta = await mkdtemp(join(tmpdir(), "noel-sb-"));
  try {
    const s = new StorageSupabase({ url: falso.url + "/", chaveServico: "chave-servico", bucket: "b", pastaCache: join(pasta, "cache") });
    await writeFile(join(pasta, "master.mp4"), "MASTER-1");
    await s.salvar(join(pasta, "master.mp4"), "roteiros/v1/master.mp4");
    assert.equal(await s.existe("roteiros/v1/master.mp4"), true);
    assert.equal(await s.existe("roteiros/v1/outro.mp4"), false);

    // Master: baixa uma vez; a segunda chamada usa o cache da instância.
    const a = await s.paraLocal("roteiros/v1/master.mp4", join(pasta, "job1"));
    const b = await s.paraLocal("roteiros/v1/master.mp4", join(pasta, "job2"));
    assert.equal(a, b);
    assert.equal(await readFile(a, "utf8"), "MASTER-1");
    assert.equal(falso.chamadas.filter((c) => c.startsWith("GET")).length, 1);

    // Trocar o master no bucket muda o eTag e invalida o cache.
    await writeFile(join(pasta, "master.mp4"), "MASTER-2-novo");
    await s.salvar(join(pasta, "master.mp4"), "roteiros/v1/master.mp4");
    const c = await s.paraLocal("roteiros/v1/master.mp4", join(pasta, "job3"));
    assert.notEqual(c, a);
    assert.equal(await readFile(c, "utf8"), "MASTER-2-novo");

    // Fora de roteiros/: vai para a pasta do job, sem cache.
    await writeFile(join(pasta, "nome.wav"), "NOME");
    await s.salvar(join(pasta, "nome.wav"), "tts/abc.wav");
    const d = await s.paraLocal("tts/abc.wav", join(pasta, "job4"));
    assert.ok(d.startsWith(join(pasta, "job4")));
    assert.equal(await readFile(d, "utf8"), "NOME");

    await assert.rejects(s.paraLocal("tts/nao-existe.wav", join(pasta, "job5")), /não encontrado/);
    await assert.rejects(s.paraLocal("../fora", join(pasta, "job5")), /caminho inválido/);

    const link = await s.linkAssinado("videos/p1.mp4", 3600);
    assert.equal(link, `${falso.url}/storage/v1/object/sign/b/videos/p1.mp4?token=abc`);
  } finally {
    falso.fechar();
    await rm(pasta, { recursive: true, force: true });
  }
});
