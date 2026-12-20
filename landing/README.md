# Landing page — venda do vídeo

Página única, estática, mobile-first. Sem backend: o pedido gera um Pix copia e cola com valor e código do pedido, e o cliente manda o comprovante pelo WhatsApp.

## Fluxo do cliente
1. Lê a oferta e (opcional) joga a mini caça aos presentes.
2. Digita o primeiro nome da criança (e, se quiser, quem presenteia).
3. Copia o Pix de R$ 4,90 e paga no app do banco. O código do pedido (ex.: `NOELWRM2TA`) vai no Pix e aparece no extrato.
4. Toca em "Já paguei" e o WhatsApp abre com o pedido escrito; é só anexar o comprovante.

## Antes de divulgar
```bash
cp landing/config.exemplo.js landing/config.js   # e preencha chave Pix, nome, cidade, WhatsApp e prazo
```
Enquanto o `config.js` estiver com valores de exemplo, a página mostra a faixa amarela "MODO TESTE".
O `config.js` fica fora do git: ele tem a chave Pix e o nome do recebedor.

**Teste com Pix real antes de divulgar:** gere um pedido e pague você mesmo, para confirmar que o banco aceita o código.

## Testar localmente
```bash
cd landing && python3 -m http.server 8765    # abra http://localhost:8765
```

## Painel (preparado, não ligado)
Se `eventosUrl` estiver preenchido no `config.js`, a página envia para esse endereço cada passo do funil:
`visita`, `jogo_completo`, `pix_gerado` (com código, nome e valor), `pix_copiado` e `comprovante_clicado`.
Links com parâmetro (ex.: `?origem=instagram`) mandam a origem junto, para medir de onde vêm as vendas.

## Arquivos
- `index.html`: a página
- `pix.js`: gera o BR Code (CRC16 conferido com o exemplo do manual do Banco Central)
- `vendor/qrcode.js`: QR Code (qrcode-generator 1.4.4, MIT, Kazuhiko Arase)
- `config.exemplo.js`: modelo de configuração
