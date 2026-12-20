// Servidor local que imita a Vercel: estáticos de public/ + funções de api/.
// Uso: npm run dev   (sem chaves = pagamento simulado e banco em memória)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const envLocal = path.join(RAIZ, ".env.local");
if (fs.existsSync(envLocal)) {
  for (const l of fs.readFileSync(envLocal, "utf8").split("\n")) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const { PASTA_VIDEOS } = await import("./lib/store.js");

const ROTAS = [
  [/^\/api\/config$/, "api/config.js"],
  [/^\/api\/pedidos$/, "api/pedidos/index.js"],
  [/^\/api\/pedidos\/([^/]+)$/, "api/pedidos/[codigo].js", "codigo"],
  [/^\/api\/webhooks\/mercadopago$/, "api/webhooks/mercadopago.js"],
  [/^\/api\/eventos$/, "api/eventos.js"],
];
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".ico": "image/x-icon" };

function servirArquivo(req, res, arquivo, extras = {}) {
  const tam = fs.statSync(arquivo).size;
  const tipo = TIPOS[path.extname(arquivo)] || "application/octet-stream";
  const faixa = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (faixa) {   // o player de vídeo do iPhone exige Range
    const ini = faixa[1] ? +faixa[1] : 0, fim = faixa[2] ? +faixa[2] : tam - 1;
    res.writeHead(206, { "Content-Type": tipo, "Content-Range": `bytes ${ini}-${fim}/${tam}`,
      "Accept-Ranges": "bytes", "Content-Length": fim - ini + 1, ...extras });
    return fs.createReadStream(arquivo, { start: ini, end: fim }).pipe(res);
  }
  res.writeHead(200, { "Content-Type": tipo, "Content-Length": tam, "Accept-Ranges": "bytes", ...extras });
  fs.createReadStream(arquivo).pipe(res);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://local");
  for (const [re, arquivo, param] of ROTAS) {
    const m = re.exec(url.pathname);
    if (!m) continue;
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const bruto = Buffer.concat(chunks).toString("utf8");
    try { req.body = bruto ? JSON.parse(bruto) : undefined; } catch { req.body = bruto; }
    req.query = Object.fromEntries(url.searchParams);
    if (param) req.query[param] = decodeURIComponent(m[1]);
    const { default: handler } = await import(path.join(RAIZ, arquivo));
    return handler(req, res);
  }
  if (url.pathname.startsWith("/dev-videos/")) {
    const arq = path.join(PASTA_VIDEOS, path.basename(url.pathname));
    if (!fs.existsSync(arq)) { res.writeHead(404); return res.end(); }
    const dl = url.searchParams.get("download");
    return servirArquivo(req, res, arq, dl ? { "Content-Disposition":
      `attachment; filename*=UTF-8''${encodeURIComponent(dl)}` } : {});
  }
  let arq = path.join(RAIZ, "public", path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ""));
  if (fs.existsSync(arq) && fs.statSync(arq).isDirectory()) arq = path.join(arq, "index.html");
  if (!arq.startsWith(path.join(RAIZ, "public")) || !fs.existsSync(arq)) {
    res.writeHead(404); return res.end("não encontrado");
  }
  servirArquivo(req, res, arq);
}).listen(process.env.PORT || 3000, () =>
  console.log(`Noel Express local: http://localhost:${process.env.PORT || 3000}`));
