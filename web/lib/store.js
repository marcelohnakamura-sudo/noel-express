// Dados e arquivos: Supabase (produção) ou memória + disco local (desenvolvimento).
import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG, bancoSimulado } from "./config.js";

// ----------------------------------------------------------- Supabase (REST)
function sb(caminho, opcoes = {}) {
  const { url, chave } = CONFIG.supabase;
  return fetch(`${url}${caminho}`, {
    ...opcoes,
    headers: { apikey: chave, Authorization: `Bearer ${chave}`,
      "Content-Type": "application/json", ...(opcoes.headers || {}) },
  });
}

async function sbJson(caminho, opcoes) {
  const r = await sb(caminho, opcoes);
  const txt = await r.text();
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${txt.slice(0, 300)}`);
  return txt ? JSON.parse(txt) : null;
}

const filtro = (campos) =>
  Object.entries(campos).map(([k, v]) => `${k}=eq.${encodeURIComponent(v)}`).join("&");

const supabase = {
  async criarPedido(p) {
    const [linha] = await sbJson("/rest/v1/pedidos", { method: "POST",
      headers: { Prefer: "return=representation" }, body: JSON.stringify(p) });
    return linha;
  },
  async buscarPedido(campos) {
    const [linha] = await sbJson(`/rest/v1/pedidos?${filtro(campos)}&select=*&limit=1`);
    return linha || null;
  },
  /** Atualiza só se `condicao` bater (trava otimista). Devolve a linha ou null. */
  async atualizarPedido(codigo, campos, condicao = {}) {
    const linhas = await sbJson(`/rest/v1/pedidos?${filtro({ codigo, ...condicao })}`, {
      method: "PATCH", headers: { Prefer: "return=representation" },
      body: JSON.stringify({ ...campos, atualizado_em: new Date().toISOString() }) });
    return linhas[0] || null;
  },
  async registrarEvento(e) {
    await sbJson("/rest/v1/eventos", { method: "POST", body: JSON.stringify(e) });
  },
  async salvarVideo(nomeArquivo, caminhoLocal) {
    const { bucket } = CONFIG.supabase;
    const r = await sb(`/storage/v1/object/${bucket}/${nomeArquivo}`, { method: "POST",
      headers: { "Content-Type": "video/mp4", "x-upsert": "true" },
      body: await fs.readFile(caminhoLocal) });
    if (!r.ok) throw new Error(`Upload ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return nomeArquivo;
  },
  async linksVideo(nomeArquivo, nomeDownload) {
    const { bucket, url } = CONFIG.supabase;
    const { signedURL } = await sbJson(`/storage/v1/object/sign/${bucket}/${nomeArquivo}`, {
      method: "POST", body: JSON.stringify({ expiresIn: CONFIG.linkValidadeS }) });
    const assistir = `${url}/storage/v1${signedURL}`;
    return { assistir, baixar: `${assistir}&download=${encodeURIComponent(nomeDownload)}` };
  },
};

// ------------------------------------------------------- memória (dev/teste)
const pedidos = new Map();
export const eventosMemoria = [];
const PASTA_VIDEOS = path.join(CONFIG.tmp, "videos");

const memoria = {
  async criarPedido(p) {
    const agora = new Date().toISOString();
    const linha = { ...p, criado_em: agora, atualizado_em: agora };
    pedidos.set(p.codigo, linha);
    return { ...linha };
  },
  async buscarPedido(campos) {
    for (const p of pedidos.values())
      if (Object.entries(campos).every(([k, v]) => String(p[k]) === String(v))) return { ...p };
    return null;
  },
  async atualizarPedido(codigo, campos, condicao = {}) {
    const p = pedidos.get(codigo);
    if (!p || !Object.entries(condicao).every(([k, v]) => p[k] === v)) return null;
    Object.assign(p, campos, { atualizado_em: new Date().toISOString() });
    return { ...p };
  },
  async registrarEvento(e) {
    eventosMemoria.push({ ...e, criado_em: new Date().toISOString() });
  },
  async salvarVideo(nomeArquivo, caminhoLocal) {
    await fs.mkdir(PASTA_VIDEOS, { recursive: true });
    await fs.copyFile(caminhoLocal, path.join(PASTA_VIDEOS, path.basename(nomeArquivo)));
    return nomeArquivo;
  },
  async linksVideo(nomeArquivo, nomeDownload) {
    const assistir = `/dev-videos/${path.basename(nomeArquivo)}`;
    return { assistir, baixar: `${assistir}?download=${encodeURIComponent(nomeDownload)}` };
  },
};

export const store = () => (bancoSimulado() ? memoria : supabase);
export { PASTA_VIDEOS };
