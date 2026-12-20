// Monta o vídeo personalizado.
//
// Estratégia para sair rápido (o cliente está esperando na tela):
//  - cenas SEM nome na tela: codificadas uma vez e guardadas em cache (base);
//  - cenas COM nome na tela: codificadas por pedido, com o cartão do nome por cima;
//  - os segmentos são colados sem recodificar (mesmos parâmetros de codificação);
//  - o áudio é uma pista única: falas fixas + falas com o nome, mixadas em JS.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { CONFIG } from "./config.js";
import { ffmpeg } from "./ffmpeg.js";
import { TAXA, gravarWav, mixar } from "./audio.js";
import { falar, encaixar } from "./tts.js";

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ROTEIRO = JSON.parse(readFileSync(path.join(RAIZ, "lib", "roteiro.json"), "utf8"));
const ASSETS = path.join(RAIZ, "assets", "video");
GlobalFonts.registerFromPath(path.join(RAIZ, "assets", "fonts", "DejaVuSans-Bold.ttf"), "Noel");

const { largura: L, altura: A, fps: FPS } = ROTEIRO.formato;
// Parâmetros idênticos em todos os segmentos: é o que permite colar sem recodificar.
const ENC = ["-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
  "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", FPS, "-g", FPS * 2,
  "-sc_threshold", 0, "-video_track_timescale", 15360];

export const cenas = ROTEIRO.cenas;
export const duracaoTotal = cenas.reduce((s, c) => s + c.duracao, 0);
export const totalPresentes = cenas.reduce((s, c) => s + c.presentes, 0);

const hash = (x) => crypto.createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 12);
const preencher = (txt, v) => txt.replace(/\{(nome|de)\}/g, (_, k) => v[k] || "");

function caminhoAsset(cena) {
  const p = cena.asset && path.join(ASSETS, cena.asset);
  return p && existsSync(p) ? p : null;
}

// ------------------------------------------------------------------ imagens

function caixaPresente(ctx, x, y, t) {
  ctx.fillStyle = "#d01818"; ctx.fillRect(x, y, t, t);
  ctx.fillStyle = "#f2c230";
  ctx.fillRect(x + t * 0.43, y, t * 0.14, t); ctx.fillRect(x, y + t * 0.43, t, t * 0.14);
}

async function placeholderPng(cena, destino) {
  const c = createCanvas(L, A), x = c.getContext("2d");
  x.fillStyle = cena.cor; x.fillRect(0, 0, L, A);
  x.fillStyle = "#fff"; x.textAlign = "center"; x.font = "40px Noel";
  x.fillText(cena.rotulo, L / 2, A * 0.18);
  x.font = "24px Noel"; x.fillStyle = "rgba(255,255,255,.55)";
  x.fillText("(cena provisória)", L / 2, A * 0.18 + 44);
  for (let i = 0; i < cena.presentes; i++)
    caixaPresente(x, 140 + (i % 3) * 170, A * 0.42 + Math.floor(i / 3) * 170, 110);
  await fs.writeFile(destino, c.toBuffer("image/png"));
}

function ajustarFonte(ctx, texto, tamanho, max) {
  let t = tamanho;
  do { ctx.font = `${t}px Noel`; } while (ctx.measureText(texto).width > max && --t > 20);
  return t;
}

async function cartaoNomePng(linhas, destino) {
  const tamanhos = linhas.map((_, i) => (i === 0 ? 84 : 44));
  const medir = createCanvas(10, 10).getContext("2d");
  const usados = linhas.map((l, i) => ajustarFonte(medir, l, tamanhos[i], L - 110));
  const alto = usados.reduce((s, t) => s + t * 1.3, 0) + 60;
  const c = createCanvas(L, Math.ceil(alto)), x = c.getContext("2d");
  x.fillStyle = "rgba(20,6,6,0.55)";
  x.beginPath(); x.roundRect(30, 0, L - 60, alto, 36); x.fill();
  x.textAlign = "center"; x.textBaseline = "top";
  let y = 30;
  linhas.forEach((linha, i) => {
    x.font = `${usados[i]}px Noel`;
    x.shadowColor = "rgba(0,0,0,.6)"; x.shadowBlur = 10; x.shadowOffsetY = 3;
    x.fillStyle = i === 0 ? "#f2c230" : "#ffffff";
    x.fillText(linha, L / 2, y);
    y += usados[i] * 1.3;
  });
  await fs.writeFile(destino, c.toBuffer("image/png"));
}

// -------------------------------------------------------------------- vídeo

async function entradaFundo(cena, pasta) {
  const asset = caminhoAsset(cena);
  if (asset) {
    return { args: ["-stream_loop", -1, "-i", asset],
      filtro: `scale=${L}:${A}:force_original_aspect_ratio=increase,crop=${L}:${A},fps=${FPS},setsar=1,format=yuv420p` };
  }
  await fs.mkdir(pasta, { recursive: true });
  const png = path.join(pasta, `fundo-${cena.id}-${hash(cena)}.png`);
  if (!existsSync(png)) await placeholderPng(cena, png);
  return { args: ["-loop", 1, "-framerate", FPS, "-i", png],
    filtro: `fps=${FPS},setsar=1,format=yuv420p` };
}

async function segmentoBase(cena) {
  const pasta = path.join(CONFIG.tmp, "base");
  await fs.mkdir(pasta, { recursive: true });
  const asset = caminhoAsset(cena);
  const chave = hash([cena, ENC, asset && statSync(asset).mtimeMs]);
  const destino = path.join(pasta, `${cena.id}-${chave}.mp4`);
  if (existsSync(destino)) return destino;
  const { args, filtro } = await entradaFundo(cena, pasta);
  const tmp = `${destino}.${process.pid}.tmp.mp4`;
  await ffmpeg([...args, "-vf", filtro, "-frames:v", Math.round(cena.duracao * FPS), ...ENC, tmp]);
  await fs.rename(tmp, destino);
  return destino;
}

async function segmentoComNome(cena, valores, pasta) {
  const cfg = cena.nome_na_tela;
  const png = path.join(pasta, `nome-${cena.id}.png`);
  await cartaoNomePng(cfg.linhas.map((l) => preencher(l, valores)), png);
  const { args, filtro } = await entradaFundo(cena, path.join(CONFIG.tmp, "base"));
  const fadeOut = Math.max(cfg.de, cfg.ate - 0.35);
  const destino = path.join(pasta, `${cena.id}.mp4`);
  await ffmpeg([...args, "-loop", 1, "-framerate", FPS, "-i", png,
    "-filter_complex",
    `[0:v]${filtro}[b];` +
    `[1:v]format=rgba,fade=t=in:st=${cfg.de}:d=0.35:alpha=1,fade=t=out:st=${fadeOut}:d=0.35:alpha=1[n];` +
    `[b][n]overlay=0:H*${cfg.y}-h/2:format=auto,format=yuv420p[v]`,
    "-map", "[v]", "-frames:v", Math.round(cena.duracao * FPS), ...ENC, destino]);
  return destino;
}

/** Codifica as cenas fixas (pode ser chamado para aquecer a instância). */
export async function prepararBase() {
  for (const c of cenas) if (!c.nome_na_tela) await segmentoBase(c);
}

// -------------------------------------------------------------------- áudio

async function montarAudio(valores, destino) {
  const pista = new Int16Array(Math.round(duracaoTotal * TAXA));
  // 1) monta a lista de falas com posição e janela de tempo
  const itens = [];
  let inicio = 0;
  for (const cena of cenas) {
    const falas = cena.falas.filter((f) => !f.so_com_de || valores.de);
    falas.forEach((f, i) => {
      const fim = i + 1 < falas.length ? falas[i + 1].t : cena.duracao;
      itens.push({ cena: cena.id, texto: preencher(f.texto, valores), em: inicio + f.t,
        janela: fim - f.t - 0.25, personalizada: /\{(nome|de)\}/.test(f.texto) });
    });
    inicio += cena.duracao;
  }
  // 2) gera todas ao mesmo tempo (as fixas já vêm prontas de assets/falas)
  const prontas = await Promise.all(itens.map(async (it) => {
    const fala = await falar(it.texto);
    return { it, fala, amostras: await encaixar(fala, it.janela) };
  }));
  // 3) mixa cada fala no seu ponto
  const registro = [];
  for (const { it, fala, amostras } of prontas) {
    mixar(pista, amostras, it.em);
    registro.push({ cena: it.cena, texto: it.texto, origem: fala.origem,
      personalizada: it.personalizada, duracao: +(amostras.length / TAXA).toFixed(2) });
  }
  await gravarWav(destino, pista);
  return registro;
}

// ---------------------------------------------------------------- principal

/** Gera o MP4 personalizado em `destino`. valores = { nome, de }. */
export async function renderizarVideo(valores, destino) {
  const t0 = Date.now();
  await fs.mkdir(CONFIG.tmp, { recursive: true });
  const pasta = await fs.mkdtemp(path.join(CONFIG.tmp, "pedido-"));
  try {
    const [segmentos, falas] = await Promise.all([
      (async () => {
        const out = [];
        for (const c of cenas)
          out.push(c.nome_na_tela ? await segmentoComNome(c, valores, pasta) : await segmentoBase(c));
        return out;
      })(),
      montarAudio(valores, path.join(pasta, "audio.wav")),
    ]);

    const lista = path.join(pasta, "lista.txt");
    await fs.writeFile(lista, segmentos.map((s) => `file '${s}'\n`).join(""));
    const video = path.join(pasta, "video.mp4");
    await ffmpeg(["-f", "concat", "-safe", 0, "-i", lista, "-c", "copy", video]);
    await ffmpeg(["-i", video, "-i", path.join(pasta, "audio.wav"),
      "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
      "-shortest", "-movflags", "+faststart", destino]);

    return { duracao: duracaoTotal, segundos: +((Date.now() - t0) / 1000).toFixed(2), falas };
  } finally {
    await fs.rm(pasta, { recursive: true, force: true });
  }
}
