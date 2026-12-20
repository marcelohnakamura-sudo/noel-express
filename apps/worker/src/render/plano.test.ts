import { test } from "node:test";
import assert from "node:assert/strict";
import { argsMix, planejarEncaixe } from "./plano";

const janela = { duracaoMaxMs: 2000, alinhamento: "inicio" as const };

test("clipe curto entra sem aceleração", () => {
  assert.deepEqual(planejarEncaixe(1500, janela), { acao: "encaixar", atempo: 1, duracaoFinalMs: 1500, deslocamentoMs: 0 });
});

test("alinhamento ao centro distribui a folga", () => {
  const r = planejarEncaixe(1500, { ...janela, alinhamento: "centro" });
  assert.equal(r.acao === "encaixar" && r.deslocamentoMs, 250);
});

test("clipe até 15% maior é acelerado para caber", () => {
  const r = planejarEncaixe(2200, janela);
  assert.equal(r.acao, "encaixar");
  assert.equal(r.acao === "encaixar" && r.atempo, 1.1);
  assert.equal(r.acao === "encaixar" && r.duracaoFinalMs, 2000);
});

test("clipe mais de 15% maior vai para o fallback", () => {
  assert.deepEqual(planejarEncaixe(2400, janela), { acao: "fallback" });
});

test("comando de mix copia o vídeo e posiciona os slots", () => {
  const args = argsMix({
    master: "m.mp4", narracao: "n.wav", trilha: "t.wav", efeitos: "e.wav",
    clipes: [{ arquivo: "a.wav", inicioMs: 5300 }, { arquivo: "b.wav", inicioMs: 120300 }],
    saida: "o.mp4",
  });
  const fc = args[args.indexOf("-filter_complex") + 1]!;
  assert.match(fc, /\[4:a\]adelay=5300:all=1\[s0\]/);
  assert.match(fc, /\[5:a\]adelay=120300:all=1\[s1\]/);
  assert.match(fc, /amix=inputs=5:normalize=0:duration=first/);
  assert.equal(args[args.indexOf("-c:v") + 1], "copy");
  assert.ok(args.includes("+faststart"));
});
