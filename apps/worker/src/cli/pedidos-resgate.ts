/**
 * Resgate de pedidos (D-007), até existir o painel (E7). Usa DATABASE_URL do .env.
 *
 *   pnpm --filter @noel/worker pedidos:erro                 lista pedidos em erro e com vídeo genérico
 *   pnpm --filter @noel/worker pedidos:resgatar <id>        renderiza de novo, com o nome
 *   pnpm --filter @noel/worker pedidos:generico <id>        entrega já o vídeo genérico (sem esperar o prazo)
 *
 * Não mostra nome de criança nem e-mail: só ids (LGPD). O detalhe fica no banco.
 */
import "../env";
import { avisosPendentes, criarConexao, listarParaResgate, reenfileirar } from "@noel/db";
import { prazoResgateMin } from "../processar";

const [comando, id] = process.argv.slice(2);
const sql = criarConexao(undefined, { max: 1 });
const min = (d: Date | null) => (d ? Math.round((Date.now() - d.getTime()) / 60_000) : null);

try {
  if (comando === "listar") {
    const prazo = prazoResgateMin();
    const pedidos = await listarParaResgate(sql);
    if (pedidos.length === 0) console.log("Nenhum pedido em erro nem com vídeo genérico.");
    for (const p of pedidos) {
      const emErro = min(p.erro_em);
      const resta = p.status === "erro" && emErro !== null && prazo > 0 && !p.generico_tentado ? Math.max(0, prazo - emErro) : null;
      console.log(
        [
          p.id,
          `status=${p.status}`,
          `entrega=${p.entrega}`,
          `pago_ha=${min(p.pago_em) ?? "?"}min`,
          emErro !== null ? `em_erro_ha=${emErro}min` : null,
          resta !== null ? `generico_em=${resta}min` : p.status === "erro" ? "generico=manual" : null,
          p.escolha_cliente ? `escolha=${p.escolha_cliente}` : null,
          p.avisos_pendentes ? `avisos_nao_enviados=${p.avisos_pendentes}` : null,
        ].filter(Boolean).join("  "),
      );
      if (p.erro_motivo) console.log(`    motivo: ${p.erro_motivo.slice(0, 200)}`);
    }
    const avisos = await avisosPendentes(sql);
    if (avisos.length) console.log(`\n${avisos.length} aviso(s) ainda não enviados por e-mail (provedor pendente, plano §5.7).`);
  } else if ((comando === "resgatar" || comando === "generico") && id) {
    const ok = await reenfileirar(sql, id, { generico: comando === "generico" });
    console.log(
      ok
        ? comando === "generico" ? "Vídeo genérico na fila. O cliente é avisado quando sair." : "Na fila para renderizar de novo, com o nome."
        : comando === "generico" ? "Recusado: o vídeo genérico só vale para pedido em erro." : "Recusado: o pedido não existe ou não está pronto nem em erro.",
    );
    if (!ok) process.exitCode = 1;
  } else {
    console.error("uso: pedidos-resgate listar | resgatar <id> | generico <id>");
    process.exitCode = 2;
  }
} finally {
  await sql.end();
}
