// Copie este arquivo para config.js e preencha. O config.js NÃO vai para o git
// (tem a sua chave Pix e o nome do recebedor).
window.NOEL_CONFIG = {
  marca: "Noel Express",              // nome provisório
  preco: 4.90,
  prazo: "3 horas",                   // promessa de entrega: só prometa o que dá pra cumprir
  whatsapp: "5511999999999",          // DDI + DDD + número, só dígitos: recebe os pedidos
  eventosUrl: "",                     // opcional: endereço que recebe os eventos do funil (painel)
  pix: {
    chave: "SUA-CHAVE-PIX",           // e-mail, telefone (+55...), CPF/CNPJ ou chave aleatória
    nome: "NOME DO RECEBEDOR",        // como aparece no banco (até 25 letras)
    cidade: "SAO PAULO",              // até 15 letras
  },
};
