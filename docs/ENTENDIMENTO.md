# Entendimento do produto — Noel Express (nome provisório)

Data: 20/12/2026. Fonte da verdade: `docs/brief-produto.md`. Este documento registra como a sessão de desenvolvimento entendeu o produto, como pretende montar o pipeline de renderização e quais são os riscos técnicos.

---

## 1. O produto em uma frase

Pais compram, pelo celular e em menos de dois minutos, um vídeo do Papai Noel em que ele chama a criança pelo nome e pede ajuda para encontrar os presentes que os duendes perderam; o vídeo fica pronto em minutos, no painel do cliente e por e-mail.

## 2. O que entendi

### Para quem e por quê
- **Quem paga:** pais (e avós, tios) no celular, perto do Natal, com pressa.
- **Quem assiste:** a criança, que ouve o próprio nome e vira "ajudante do Papai Noel".
- **Concorrente de referência (Elfi):** vídeo longo, muitas opções, a partir de R$ 29,99, entrega em até 2 h, e um **banco de nomes pré-gravados** — nome fora da lista fica de fora.

### Onde vencemos
| Fraqueza do concorrente | Nossa resposta |
|---|---|
| Nome fora do banco não funciona | Nome gerado por TTS na hora: **qualquer nome funciona** |
| Formulário longo e muitas opções | 3 campos (nome da criança, e-mail, quem presenteia opcional) e 1 produto |
| Entrega em até 2 h | Entrega em **minutos** (renderização automática) |
| Preço a partir de R$ 29,99 | Custo marginal quase zero permite preço menor (decisão do dono) |
| Vídeo "para ver uma vez" | **Caça aos presentes**: a criança procura, conta e quer assistir de novo |

### O conceito "caça aos presentes"
1. **Abertura (Seedance, fixa):** Papai Noel na oficina, falando com a câmera — lábios sincronizados, **sem nome** (a fala é igual para todos).
2. **Chamado:** a narração em voz do Papai Noel continua sobre imagens da oficina e chama a criança pelo nome: os duendes perderam os presentes e ele precisa de ajuda.
3. **Miolo — 5 a 7 cenas de caça (stock + Veo/Flow, fixas):** cada cena tem presentes escondidos; a narração apresenta a cena, dá tempo para procurar e elogia ("Muito bem, {nome}!").
4. **Fechamento (Seedance, fixo):** Papai Noel agradece e diz quantos presentes havia escondidos.

### Escopo da v1 (fechado no brief)
Dentro: landing mobile-first com demo e CTA único; formulário mínimo; Pix; área do cliente com "meus vídeos" (assistir/baixar, acesso por e-mail/código); um único roteiro; painel interno de pedidos (pago, renderizando, pronto, erro).
Fora: fotos, irmãos/grupo, ligação, edições, outros idiomas.

---

## 3. A ideia técnica central: o vídeo é o mesmo para todos — só o áudio muda

Pelo brief, abertura, miolo e fechamento são **assets fixos**, e a única parte personalizada é o **áudio do nome** encaixado na narração. Consequência importante:

> A montagem visual (cortes, ordem das cenas, transições, destaques dos presentes, contador na tela, trilha) pode ser feita **uma única vez** e exportada como um **"master base"**. Por pedido, o ffmpeg só precisa **mixar o áudio** (narração + nome nos slots + trilha) e juntar com o vídeo do master **sem recodificar a imagem** (`-c:v copy`).

Isso entrega exatamente o que o brief pede ("ffmpeg monta o MP4: abertura → narração com nome → cenas → fechamento"), só que dividindo o trabalho em duas etapas: a pesada (imagem) uma vez por versão de roteiro, e a leve (áudio) por pedido.

**Teste feito nesta sessão** (vídeo sintético de 4 min, 720p, H.264, contêiner da sessão): o remix de áudio com dois slots de nome + cópia do vídeo levou **~4,4 s** e o clipe caiu exatamente dentro das janelas de silêncio. Recodificar o vídeo inteiro por pedido levaria de dezenas de segundos a minutos e custaria CPU proporcional às vendas; com cópia de stream, o custo por pedido é praticamente só o TTS (quando o nome não está em cache) e o armazenamento do MP4.

---

## 4. Pipeline de renderização, passo a passo

### Etapa A — uma vez por versão de roteiro ("preparar o master")

Entradas, todas fixas e versionadas por um manifesto (`assets/roteiro-v1/roteiro.json`):
- clipes Seedance (abertura e fechamento), clipes stock e clipes Veo/Flow do miolo;
- **narração mestre** gerada no mesmo TTS e na mesma voz que serão usados para o nome, já com **janelas de silêncio** onde entram os slots;
- trilha musical e efeitos (com licença comercial);
- **mapa de slots** (JSON): para cada slot, id, instante de início (ms), duração máxima, texto-modelo e variante de fallback.

Passos:
1. `montar-master`: ffmpeg lê o manifesto, normaliza tudo para o mesmo formato (ex.: 1080×1920 ou 1920×1080, 30 fps, H.264 High, `yuv420p`), concatena na ordem e exporta **`master.mp4` sem áudio**.
   - Alternativa equivalente: a montagem é feita em editor (DaVinci, CapCut, Premiere) e exportada; o script só valida o formato. O manifesto continua sendo a referência das durações e dos slots.
2. Exportar os **stems de áudio**: `narracao-mestre.wav` (com buracos nos slots), `trilha.wav`, `efeitos.wav`, todos 48 kHz, com a mesma duração do master.
3. Validar: a duração de todos os stems é igual à do master; cada slot cai em silêncio na narração; a soma dos presentes escondidos bate com a contagem dita no fechamento.
4. Subir master, stems e mapa de slots para o storage em `roteiros/v1/…`. Esses arquivos são imutáveis: um roteiro novo vira `v2`.

### Etapa B — por pedido (o worker)

1. **Gatilho:** o webhook do provedor Pix confirma o pagamento → pedido muda para `pago` → entra na fila (`na_fila`).
2. **Worker pega o job** (fila em Postgres com `FOR UPDATE SKIP LOCKED`; um pedido nunca é processado por dois workers) → `renderizando`.
3. **Normaliza o nome** (ver §5) e monta a lista de frases-slot do roteiro: ex. `"{nome}!"`, `"Muito bem, {nome}!"`, `"Um presente especial de {presenteador}"`.
4. **Resolve cada frase-slot no cache de TTS** (ver §6). Falta no cache → chama o TTS, normaliza volume e grava no cache.
5. **Encaixa cada clipe no seu slot:**
   - corta silêncio do começo e do fim (`silenceremove`);
   - normaliza a loudness para o mesmo alvo da narração mestre (`loudnorm`, alvo único para todo o projeto, ex. −16 LUFS);
   - se o clipe for **maior** que a janela: acelera até 1,15× (`atempo`); se ainda não couber, o pedido **falha e entra na escada de resgate da D-007** (aviso ao dono, resgate em até 2 h e, por último, o vídeo genérico com as variantes de fallback, com aviso ao cliente). *(Antes da D-007: usava a variante de fallback em silêncio.)*
   - se for **menor**: centraliza (ou alinha à esquerda, conforme o mapa) e completa com silêncio;
   - fade de 10–20 ms nas bordas para não estalar.
6. **Mixa e junta** (comando validado no teste desta sessão, simplificado):
   ```bash
   ffmpeg -i master.mp4 -i narracao-mestre.wav -i trilha.wav -i slot1.wav -i slot2.wav \
     -filter_complex "[3:a]adelay=5300:all=1[s1];[4:a]adelay=120300:all=1[s2];\
   [1:a][2:a][s1][s2]amix=inputs=4:normalize=0:duration=first[a]" \
     -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 128k -movflags +faststart pedido.mp4
   ```
   `+faststart` deixa o vídeo começar a tocar no celular antes de baixar tudo.
7. **Verifica a saída** (`ffprobe`): tem vídeo e áudio, duração igual à do master ± 50 ms, tamanho dentro do esperado.
8. **Sobe o MP4** para o storage em `pedidos/{id-do-pedido}/video.mp4` (caminho não adivinhável; acesso por URL assinada de curta duração).
9. **Marca `pronto`**, grava o caminho e o tempo de render, e **envia o e-mail** com o link para o painel "meus vídeos".
10. **Erro em qualquer passo:** até 3 novas tentativas com espera crescente; depois `erro`, com o motivo visível no painel interno e um botão "renderizar de novo". O job é idempotente: rodar duas vezes gera o mesmo resultado no mesmo caminho.

### Como o slot do nome funciona (resumo)

- A narração mestre tem **janelas de silêncio** nos pontos onde o nome entra. A trilha musical continua por baixo, e isso esconde a emenda.
- Cada janela tem um **texto-modelo**. Recomendação: o slot ser uma **frase curta inteira com o nome** ("Muito bem, Ana!"), e não só a palavra solta. O nome dito dentro de uma frase sai com entonação natural; o nome isolado costuma soar recortado.
- A narração mestre e as frases-slot usam **o mesmo provedor, a mesma voz e os mesmos parâmetros de TTS**; é isso que faz a emenda não aparecer. Trocar a voz significa regenerar a narração mestre e invalidar o cache.
- **Onde o nome não entra:** nas falas de Seedance com a boca visível (abertura e fechamento), porque não há sincronia labial para o nome. Se quisermos o nome no fechamento, ele entra em voz em off sobre um plano em que a boca do Papai Noel não aparece (de costas, plano aberto, trenó partindo), ou numa cartela de texto (fora da v1, ver §7).
- **Quem presenteia (opcional):** é um segundo tipo de slot. Se o campo vier vazio, usa a variante sem nome ("Um presente muito especial para você"), gerada uma vez, da mesma duração.
- **Limites do formulário:** primeiro nome com até 2 palavras (nomes compostos como "Maria Eduarda" são comuns), até ~20 caracteres, só letras, acentos, espaço, hífen e apóstrofo. As janelas são dimensionadas para o caso longo ("Maria Eduarda", "Pedro Henrique").

---

## 5. Normalização do nome

- `trim`, espaços múltiplos viram um só, Unicode NFC.
- Exibição: capitalização de nome próprio ("maria eduarda" → "Maria Eduarda"; partículas como "de" e "da" não entram no primeiro nome).
- **Chave de cache:** minúsculas, NFC, **acentos preservados** ("Ícaro" e "Icaro" podem ser pronunciados diferente pelo TTS; não é seguro juntar).
- **Bloqueio:** dígitos, emojis, URLs e lista de palavrões/ofensas. Sem isso, alguém pode fazer o Papai Noel dizer uma ofensa num vídeo que pode viralizar.
- **Correção de pronúncia:** o painel interno permite cadastrar uma grafia fonética (ou SSML `<phoneme>`/`<sub>`, se o provedor suportar) para um nome, usada só na geração do áudio (ex.: "Kauê" → "Cauê").

## 6. Estratégia de cache de nomes comuns

Objetivo: em temporada, quase todo pedido deve sair **sem chamar o TTS**, o que é mais rápido, mais barato, imune a instabilidade do provedor e com pronúncia já conferida.

- **Chave:** `hash(provedor, voz, modelo, parâmetros, versão_do_roteiro, id_do_slot, texto_final_normalizado)`. Mudou a voz ou o roteiro → chaves novas, sem confusão com áudio antigo.
- **Caminho no storage:** `tts-cache/{hash-da-voz}/{roteiro}/{slot}/{nome-chave}.wav` + registro na tabela `tts_cache` (status `gerado` | `revisado` | `rejeitado`, origem `pre_aquecido` | `sob_demanda`, pronúncia usada).
- **Pré-aquecimento** (pós-MVP, E2b; ver D-003): gerar os **nomes mais comuns do Brasil** (dados públicos do IBGE, "Nomes no Brasil", que trazem a frequência por década de nascimento; usar os nascidos mais recentemente, porque o público são crianças de ~2 a 10 anos — confirmar a edição mais atual do censo disponível) para todos os slots do roteiro. Sugestão: começar com os ~1.000 primeiros (cobertura alta dos pedidos) e ampliar para ~5.000 depois do Natal. Custo = nomes × slots × preço do TTS; o provedor e a lista entram no orçamento só com aprovação do dono. **Atualizado pela D-004:** os nomes saem só de modelo local, com custo zero por nome; o que pesa passa a ser o tempo de geração no Mac.
- **Revisão humana em lote:** página interna "ouvir cache" para aprovar ou reprovar pronúncias rapidamente, com os nomes mais frequentes primeiro.
- **Sob demanda:** nome fora do cache é gerado no pedido (~1–3 s), gravado como `gerado` (não revisado) e passa a valer para os próximos pedidos. O painel destaca vídeos com nomes não revisados, para uma ouvida rápida.
- **Uma voz por vídeo (D-003):** a voz é parte da chave do cache, então áudios de vozes diferentes nunca se confundem. O manifesto do roteiro declara a `vozMestre` (a voz da narração) e, opcionalmente, `vozesCompativeis`: por exemplo, uma voz local aprovada no teste de emenda mista para o banco inicial. O worker só procura no cache áudios dessas vozes e se recusa a gerar com um TTS fora delas. Isso permite um **banco inicial local** (custo zero, pós-MVP, rodado no Mac do dono) junto com **nomes novos pela API**, sem troca de voz perceptível, ou recusa a mistura se o teste não aprovar.
- **Divisão da voz por função (D-004):** a narração inteira é premium (Magnific com ElevenLabs), gerada uma vez e usada como ativo fixo. Os nomes saem só de modelo local, que **clona a voz da narração** a partir de trechos dela usados como referência. A emenda passa a ser entre a voz premium e o clone local. Por isso valem três regras: o mesmo tratamento de áudio (`audio.cadeiaVoz` e o mesmo alvo de loudness) nos dois lados; janelas dos slots onde a trilha ajuda a mascarar; e o teste cego de emenda como critério de aprovação. Os nomes fora do banco seguem `docs/nomes-novos.md` (decisão do dono).
- **Bônus de produto (sugestão, decisão do dono):** tocar "Ouça como o Papai Noel vai falar o nome" **antes do pagamento**. Reduz reclamação de pronúncia; o custo é contido pelo próprio cache e por limite de prévias por sessão.

## 7. Decisões técnicas que esta proposta implica (e alternativas)

- **Nome só no áudio na v1.** Mostrar o nome **na tela** (ex.: "Feliz Natal, Ana!") obriga a recodificar pelo menos aquele trecho. Dá para fazer barato (renderizar só a cartela final, com os mesmos parâmetros de codificação, e concatenar com cópia de stream), mas é mais um ponto de falha. Sugestão: v1.1.
- **Formato do vídeo:** horizontal 16:9 (TV, tablet) ou vertical 9:16 (celular, compartilhamento). Afeta a geração dos assets no Seedance e no Veo e precisa ser decidido **antes** de gerar as cenas. Sugestão: 16:9 em 1080p, porque a criança tende a assistir na TV ou no tablet, e um corte vertical pode ser derivado depois.
- **Duração:** o concorrente faz 7–9 min. Para a caça, sugiro **4–6 min** (6 cenas × ~35 s + abertura e fechamento): prende a criança, deixa o arquivo menor e o render mais rápido.

---

## 8. Riscos técnicos principais

| # | Risco | Impacto | Mitigação |
|---|---|---|---|
| 1 | **Emenda audível** entre a narração mestre e o nome (timbre, volume, entonação diferentes) | Alto: é o coração do produto | Mesma voz, modelo e parâmetros; slot = frase curta inteira; `loudnorm` com alvo único; trilha por baixo; fades curtos; teste de escuta com 20 nomes antes de vender |
| 2 | **Pronúncia** de nomes brasileiros pouco comuns (Kauê, Thalyta, Ýago, Heitor) | Médio/alto: reclamação e reembolso | Cache revisado para nomes comuns; correção fonética no painel; "renderizar de novo"; prévia do nome antes de pagar (sugestão) |
| 3 | **Nome ofensivo** digitado de propósito | Alto: dano de marca | Validação de caracteres + lista de bloqueio; nome não revisado sinalizado no painel |
| 4 | **Prazo de 5 dias** até o Natal | Alto: perder a temporada 2026 | Plano faseado: pipeline primeiro, depois o mínimo vendável; assets podem começar com versão provisória |
| 5 | **Produção dos assets** (Seedance, Veo/Flow, stock, narração) depende de trabalho criativo fora do código | Alto: sem assets não há vídeo | Pipeline desenvolvido com assets provisórios; troca por assets finais sem mexer no código (manifesto versionado) |
| 6 | **Licenças**: stock, música e termos de uso comercial de Seedance, Veo/Flow e do TTS (inclusive voz clonada) | Alto: risco jurídico | Usar só material com licença comercial para produto vendido; guardar comprovantes de licença em `assets/LICENCAS.md` |
| 7 | **Webhook Pix** perdido, duplicado ou fora de ordem | Médio: pedido pago sem vídeo | Idempotência por id de transação; conciliação periódica consultando o provedor; status no painel interno |
| 8 | **Pico em 23–24/12** | Médio | Render leve (cópia de stream); fila com limite de concorrência; cache de TTS pré-aquecido; worker escalável horizontalmente |
| 9 | **Provedor de TTS fora do ar ou lento** | Médio | Cache cobre a maioria; nova tentativa com espera crescente; pedido fica `na_fila`, não `erro`, enquanto o provedor não volta |
| 10 | **Entrega de e-mail** (domínio novo cai no spam) | Médio | SPF, DKIM e DMARC configurados; o link também aparece na tela de confirmação, e o painel é o canal principal |
| 11 | **Reprodução e compartilhamento no celular** | Médio | H.264 + AAC + `faststart`; tamanho controlado (~720p/1080p em bitrate moderado); WhatsApp recomprime vídeos grandes, então avaliar uma versão leve para compartilhar |
| 12 | **LGPD — dado de criança** (nome) e e-mail do comprador | Médio | Coletar só o primeiro nome; consentimento do responsável no checkout; política de privacidade; prazo de retenção definido; nada de dado de criança em logs |
| 13 | **Direito do consumidor** (arrependimento em compra online, reembolso) | Médio | Política de reembolso clara antes de vender (decisão do dono) |
| 14 | **Contagem de presentes errada** (o que o Papai Noel diz ≠ o que está escondido) | Médio: a criança percebe | Checklist de QA por cena no manifesto (quantos presentes, onde); conferência na etapa de preparar o master |
| 15 | **Semelhança com o concorrente** | Baixo/médio | Conceito, roteiro, identidade visual e textos próprios; nenhum material copiado |
