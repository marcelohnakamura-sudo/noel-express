// Uso: node scripts/render-teste.js Valentina ["Vovó Lúcia"]
import path from "node:path";
import { renderizarVideo } from "../lib/render.js";
const [nome = "Valentina", de] = process.argv.slice(2);
const destino = path.resolve(`out-${nome.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}.mp4`);
const r = await renderizarVideo({ nome, de }, destino);
console.log(destino);
console.log(`render ${r.segundos}s · ${r.duracao}s de vídeo`);
for (const f of r.falas) console.log(` ${f.personalizada ? "★" : " "} ${f.cena.padEnd(10)} ${String(f.duracao).padStart(5)}s ${f.origem.padEnd(6)} ${f.texto}`);
