# Noel Express: site, pagamento e vídeo na hora

Fluxo do cliente: **nome da criança → Pix → (pagamento confirmado sozinho) → vídeo de 70 s na tela → Baixar / Compartilhar.** Sem WhatsApp, sem cadastro, sem humano no meio.

- **Site:** `public/` (página única, mobile-first, com mini caça aos presentes)
- **API:** `api/` (funções da Vercel)
- **Vídeo:** `lib/render.js` + roteiro em `lib/roteiro.json`
- **Banco e arquivos:** Supabase (`supabase/schema.sql`)
- **Pagamento:** Pix pelo Mercado Pago

## Rodar local (sem nenhuma conta)
```bash
cd web && npm install
npm run dev        # http://localhost:3000 : Pix simulado aprova sozinho em 6 s, banco em memória
npm run teste      # testes: trava do render, validação, API e fluxo completo num iPhone emulado
```
Voz em desenvolvimento: `TTS_PROVEDOR=espeak` (robótica) ou `silencio`.

## Como o vídeo sai rápido
- As cenas **sem nome** são codificadas uma vez e ficam em cache.
- Por pedido, só as **3 cenas com o nome escrito** são codificadas; o resto é colado sem recodificar.
- O áudio é uma pista única: falas fixas (pré-gravadas) + as **3 falas com o nome**, geradas no pedido e mixadas no ponto certo. Se uma fala passar do tempo da cena, ela é acelerada em até 1,3x.
- Medido aqui: vídeo pronto ~10 s depois de gerar o Pix (incluindo 2 s de pagamento simulado).

## Ciclo do pedido
`aguardando_pagamento → pago → gerando → pronto` (ou `erro`, com até 2 tentativas, `cancelado`, `estornado`).
- A consulta de status é rápida; o navegador só pede o vídeo (`?gerar=1`) quando já mostra "pagamento confirmado".
- Uma trava no banco garante um único render por pedido, mesmo com várias abas ou consultas ao mesmo tempo.
- O webhook do Mercado Pago só usa o id: o pagamento é sempre conferido direto na API deles.
- O vídeo fica num bucket privado; o cliente recebe links assinados válidos por 7 dias.

## Colocar no ar (checklist do dono)
1. **Supabase:** criar o projeto → SQL Editor → rodar `supabase/schema.sql` → copiar `Project URL` e a `service_role key`.
2. **Mercado Pago:** em "Suas integrações", criar a aplicação e pegar o **Access Token**. Testar primeiro com as credenciais de teste.
3. **Voz (ElevenLabs):** criar ou escolher a voz do Papai Noel → `ELEVENLABS_API_KEY` e `ELEVENLABS_VOICE_ID`. Depois, uma vez só: `node scripts/preparar-falas.js` e commitar `assets/falas/`.
4. **Cenas:** salvar os clipes em `assets/video/` com os nomes do `lib/roteiro.json` (`abertura.mp4`, `missao.mp4`, `cena1.mp4` … `cena5.mp4`, `fechamento.mp4`). Sem eles, entram as cenas provisórias.
5. **Vercel:** importar o repositório com **Root Directory = `web`**, cadastrar as variáveis abaixo e fazer o deploy.
6. Fazer **uma compra real de R$ 4,90** antes de divulgar.

| Variável | Para quê |
|---|---|
| `MERCADOPAGO_ACCESS_TOKEN` | Pix real (sem ela: simulado) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | banco e vídeos (sem elas: memória) |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | voz do Papai Noel |
| `NOEL_URL_PUBLICA` | endereço do site, para o webhook do Mercado Pago |
| `NOEL_PRECO` (4.90), `NOEL_MARCA` | preço e marca |

## Pontos de atenção
- **Plano da Vercel:** o plano gratuito (Hobby) é para uso pessoal, não comercial. Vender exige o plano Pro (pago). Confira os termos atuais.
- **Limite de tempo da função:** `maxDuration` 60 s. Com cache frio na Vercel, o render deve ficar bem abaixo disso, mas ainda não foi medido lá.
- **Tamanho do deploy:** ffmpeg (77 MB) + canvas (33 MB) + clipes. Mantenha os clipes em 720p, com poucos MB cada.
- **Cache de nomes:** fica por instância da Vercel. Nomes repetidos podem gerar TTS de novo após um cold start (melhoria futura: guardar no Supabase).
