# Prompt — vídeo de 1 minuto da caça aos presentes (Muse)

Objetivo: gerar o **vídeo-base** da prova de conceito: abertura com o Papai Noel, 5 cenas de caça e fechamento. A narração com o nome da criança **não** é gerada aqui: ela entra depois, por cima, na montagem com ffmpeg.

## Como usar

- Se o Muse gerar 60 s de uma vez: cole o **prompt completo**.
- Se ele limitar o tamanho do clipe (comum: 5–10 s): gere **um clipe por cena**, colando o bloco "Estilo fixo" + o bloco da cena. Salve como `abertura.mp4`, `cena1.mp4` … `cena5.mp4`, `fechamento.mp4`.
- O prompt está em inglês porque os modelos de vídeo costumam obedecer melhor em inglês.

## Regras que não podem quebrar (e o porquê)

| Regra | Por quê |
|---|---|
| Vertical 9:16 | Mobile-first: o vídeo é assistido no celular |
| Papai Noel **não fala** (sem movimento de lábios) | A voz entra depois; lábio mexendo fora de sincronia denuncia na hora |
| **Sem texto na tela** | Modelos de vídeo escrevem errado; texto entra depois, se precisar |
| Sem música e sem fala no áudio | A trilha e a narração são colocadas na montagem |
| Presente sempre igual (caixa vermelha, laço dourado) | A criança precisa reconhecer o que está procurando |
| Quantidade exata de presentes por cena | A narração conta os presentes: o total tem que ser **7** |

---

## Prompt completo (60 s)

```
STYLE (applies to every shot):
Warm, cozy, magical Christmas animation with a soft 3D storybook look, gentle
golden lighting, rich reds and greens, light snowfall, slow smooth camera moves.
Vertical 9:16 format. Child-friendly, inviting, never scary. No text, no letters,
no logos anywhere on screen. No dialogue, no music, only soft ambient sound.
The hidden object in every scene is ALWAYS the same: a small red gift box with a
shiny gold ribbon bow. Gifts are hidden but findable by a 5-year-old: partially
visible, tucked among objects, with a subtle sparkle. Hold each scene steady
enough for a child to search.

SHOT 1 — OPENING (0–10s):
A kind, jolly Santa Claus with a full white beard, red suit and round glasses sits
in a big armchair by a crackling fireplace in his workshop. He looks directly at
the camera with a warm smile, waves hello, then makes a playful "shh, it's a
secret" gesture and leans in as if inviting the viewer on an adventure. His mouth
stays closed in a smile — he does not speak.

SHOT 2 — TOY WORKSHOP (10–18s):
Slow pan across Santa's busy toy workshop: wooden workbenches, half-built toys,
paint pots, spools of ribbon. Exactly 1 red gift box with gold bow is hidden
behind a stack of wooden toy blocks.

SHOT 3 — SNOWY VILLAGE (18–26s):
A cozy snowy village at dusk, glowing windows, a frozen pond, snow-covered pine
trees. Exactly 2 red gift boxes with gold bows are hidden: one half-buried in a
snowdrift, one on a windowsill among potted plants.

SHOT 4 — REINDEER STABLE (26–34s):
A warm wooden stable with friendly reindeer munching hay, lanterns glowing, bells
on the walls. Exactly 1 red gift box with gold bow is hidden inside a pile of hay,
only the gold bow peeking out.

SHOT 5 — KITCHEN WITH COOKIES (34–42s):
Mrs. Claus's kitchen: trays of gingerbread cookies, a big pot of hot cocoa, jars
of candy canes. Exactly 2 red gift boxes with gold bows are hidden: one behind
the cookie jar, one on a high shelf between jars.

SHOT 6 — CHRISTMAS TREE ROOM (42–50s):
A giant decorated Christmas tree with twinkling lights and ornaments in a grand
living room. Exactly 1 red gift box with gold bow is hidden among the ornaments
high up in the branches (not under the tree).

SHOT 7 — CLOSING (50–60s):
Back by the fireplace: Santa sits with all 7 red gift boxes with gold bows
stacked happily beside him. He gives a big proud thumbs-up to the camera, laughs
silently with a twinkle in his eye, and waves goodbye as the camera slowly pulls
back and snow falls. His mouth stays closed in a smile — he does not speak.
```

## Conferência ao receber o vídeo

- [ ] 9:16, cerca de 60 s
- [ ] Nenhuma letra na tela
- [ ] Papai Noel não mexe a boca
- [ ] Contagem por cena: 1 + 2 + 1 + 2 + 1 = **7** (ajuste a narração se o modelo errar)
- [ ] Os presentes são achados, mas não de cara
