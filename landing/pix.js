// Gera o Pix "copia e cola" (BR Code estático, padrão EMV do Banco Central).
// Uso: pixCopiaECola({ chave, nome, cidade, valor: 4.9, txid: "NOEL1234" })
(function (raiz) {
  function campo(id, valor) {
    return id + String(valor.length).padStart(2, "0") + valor;
  }

  // Nome e cidade: o padrão pede ASCII, sem acento, com tamanho máximo
  function limpar(texto, max) {
    return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9 ]/g, "").trim().slice(0, max).toUpperCase();
  }

  function crc16(texto) {
    let crc = 0xffff;
    for (let i = 0; i < texto.length; i++) {
      crc ^= texto.charCodeAt(i) << 8;
      for (let b = 0; b < 8; b++) {
        crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
        crc &= 0xffff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function pixCopiaECola({ chave, nome, cidade, valor, txid }) {
    const conta = campo("00", "br.gov.bcb.pix") + campo("01", chave.trim());
    const id = (txid || "***").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
    let payload =
      campo("00", "01") +
      campo("26", conta) +
      campo("52", "0000") +
      campo("53", "986") +
      (valor ? campo("54", Number(valor).toFixed(2)) : "") +
      campo("58", "BR") +
      campo("59", limpar(nome, 25)) +
      campo("60", limpar(cidade, 15)) +
      campo("62", campo("05", id)) +
      "6304";
    return payload + crc16(payload);
  }

  raiz.pixCopiaECola = pixCopiaECola;
  raiz.pixCrc16 = crc16;
  if (typeof module !== "undefined") module.exports = { pixCopiaECola, crc16 };
})(typeof window !== "undefined" ? window : globalThis);
