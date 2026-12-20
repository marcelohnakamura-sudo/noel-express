# Listas de nomes do banco (E2b; D-003 e D-004)

O banco de nomes é gerado **só com o modelo local** (voz clonada da narração premium), no Mac do dono, com custo zero por nome:

```bash
pnpm --filter @noel/worker cache:pre-aquecer --lista assets/nomes/nomes-comuns.txt --roteiro v1
```

## Formato

- Um nome por linha, **como aparece no vídeo** (a normalização é a mesma do formulário: "maria eduarda" vira "Maria Eduarda").
- `#` inicia um comentário (linha inteira ou fim de linha).
- Repetidos e inválidos (mais de 2 palavras, mais de 20 caracteres, termos bloqueados) são **recusados com o motivo** no relatório, sem parar o lote.
- A ordem importa: com `--limite 1000`, os primeiros 1.000 são gerados. **Coloque os mais comuns no topo.**

| Arquivo | Campo | Conteúdo |
|---|---|---|
| `nomes-comuns.txt` | nome da criança | **Modelo**: hoje traz só os nomes difíceis do teste cego, para exercitar o pipeline. Troque pela lista real (ver fontes) |
| `presenteadores-comuns.txt` | presenteador (`--campo presenteador`) | Formas comuns de quem dá o presente ("Vovó", "Tia Bia"…), até 3 palavras |

## Fontes sugeridas para a lista real

O público são crianças de ~2 a 10 anos, **nascidas entre 2016 e 2024**. A fonte precisa cobrir esses nascimentos.

| Fonte | O que traz | Observação |
|---|---|---|
| **Registro civil (cartórios): rankings anuais de nomes mais registrados** (Portal da Transparência do Registro Civil / Arpen-Brasil) | Os nomes dados aos bebês de cada ano | **Melhor para o público** (nascidos 2016–2024). Baixar os rankings anuais e juntar. Conferir formato e termos de uso |
| **IBGE, "Nomes no Brasil"** (API pública `servicodados.ibge.gov.br/api/v2/censos/nomes`) | Frequência por nome e ranking por década de nascimento e sexo, do Censo 2010 | Cobre nascidos **até 2010**: bom para nomes clássicos que voltam (Heitor, Helena), mas não pega os nomes novos da década. O ranking da API pode vir limitado aos primeiros colocados. Útil para **conferir frequência** de um nome |
| Pedidos reais (depois do lançamento) | Nomes que os clientes de fato digitaram | Todo nome gerado sob demanda já entra no cache: a lista se completa sozinha com o uso |

Comando de apoio (rodar no Mac; neste ambiente de desenvolvimento o site do IBGE está bloqueado, então ele **não foi testado contra a API real**):

```bash
pnpm --filter @noel/worker nomes:ibge --decadas 2000,2010 --saida assets/nomes/nomes-ibge.txt
```

O comando também junta rankings baixados de outras fontes (CSV com uma coluna de nome), sem repetir nomes e mantendo a ordem de frequência:

```bash
pnpm --filter @noel/worker nomes:ibge --csv ranking-2023.csv --csv ranking-2024.csv --coluna nome --saida assets/nomes/nomes-comuns.txt
```

Revise a lista antes de gerar: é ela que define o que o Papai Noel vai falar.

## Quanto gerar

Cada nome gera **uma frase por slot de nome** do roteiro (no v1: 3 frases por nome). O relatório do `cache:pre-aquecer` mostra o tempo por frase no Mac, e com ele dá para estimar o lote:
- **antes do lançamento:** o que couber, a começar pelos mais comuns (`--limite`);
- **depois do Natal:** ~5.000 nomes.

O comando pode ser interrompido e retomado, pois pula o que já está no cache.
