# Colaboração no Noel Express — guia do colaborador e regras de branch

Bem-vindo(a) ao projeto. Este documento é o combinado de trabalho de quem desenvolve o Noel Express com ajuda do Claude Code: como entrar, onde cada um trabalha e como o trabalho se encontra sem conflito.

## 1. Como você entra

1. Você recebe um convite de colaborador do repositório privado `marcelohnakamura-sudo/noel-express` no GitHub, com permissão de **Write**. Aceite com a sua própria conta do GitHub.
2. No **Claude Code na web** (claude.ai/code), autorize o acesso ao GitHub com a **sua** conta e selecione este repositório. O trabalho da sua sessão consome os limites da **sua** assinatura do Claude, não a do dono do projeto.
3. Antes de qualquer tarefa, leia nesta ordem: `CLAUDE.md`, `docs/ENTENDIMENTO.md`, `docs/DECISOES.md` e `docs/plano-de-trabalho.md`. O que está em `DECISOES.md` já foi decidido pelo dono (Marcelo) e não se rediscute na branch: se discordar, proponha — não altere por conta própria.

## 2. Regras de branch (a parte que evita o caos)

- **Ninguém trabalha direto na `main`.** A `main` só recebe trabalho via **Pull Request** revisado e aprovado pelo dono.
- **Uma branch por pessoa/sessão e por frente.** O Claude Code cria a branch de trabalho da sessão (padrão `claude/...`); se você criar branch manualmente, use `feat/<seu-nome>-<frente>` (ex.: `feat/ana-checkout`).
- **Nunca** faça push, force-push ou merge na branch de outra pessoa. Se precisar de algo que está na branch alheia, peça ou espere o PR dela entrar na `main`.
- **Sincronize antes de começar cada rodada:** traga a `main` atualizada para a sua branch. Branch velha é a mãe de quase todo conflito.
- **PR pequeno e frequente vence PR gigante:** uma frente por PR, com descrição do que mudou, como foi testado (typecheck/build/testes) e prints quando for tela.
- **Quem faz merge na `main` é o dono** (ou quem ele designar por escrito). Conflito no seu PR é responsabilidade sua de resolver, trazendo a `main` para a sua branch.
- Apague a sua branch depois que o PR for mergeado.

## 3. Divisão de frentes (território marcado)

Duas sessões de Claude editando o mesmo arquivo ao mesmo tempo geram retrabalho. Por isso cada colaborador tem uma frente combinada com o dono **antes** de começar, registrada na tabela abaixo (o dono preenche ao convidar):

| Frente | Responsável | Observações |
|---|---|---|
| Arquitetura, pipeline de vídeo/voz e decisões de produto | Marcelo (sessão principal) | Inclui worker/Cloud Run, TTS/nomes, `docs/DECISOES.md` |
| _(a preencher pelo dono ao convidar)_ | | Ex.: landing e checkout, testes, conteúdo |

- Precisa mexer fora da sua frente? Avise o dono antes. Arquivos compartilhados (`CLAUDE.md`, `docs/DECISOES.md`, `docs/plano-de-trabalho.md`, schema do banco, `package.json`/lockfile) só mudam com aviso prévio e, no caso de decisões, com aprovação do dono.
- Achou um problema fora da sua frente? Abra uma issue ou anote no PR — não corrija de passagem no mesmo PR.

## 4. Segredos e contas (inviolável)

- **Nenhum segredo no repositório, nunca:** nada de chaves de API, tokens, senhas ou `.env` real em commit, issue, PR ou print. Use `.env.example` com nomes de variáveis, sem valores.
- Acesso ao repositório **não** dá acesso às contas do projeto (Mercado Pago, Supabase, Vercel, Google Cloud, Magnific). Se um dia você precisar de acesso a algum serviço, o dono concede separadamente, com o menor privilégio possível.
- Não conecte contas, não faça deploy, não publique e não gaste nada (créditos, API paga, anúncios) sem aprovação expressa do dono. Go-live, só com a palavra dele.

## 5. Como pedir decisão

- Decisão de produto, preço, marca, prazo e fornecedor é do dono. A sua sessão deve listar a decisão pendente no resumo da rodada, com opções e recomendação — igual à sessão principal faz.
- Registre propostas em `docs/PROPOSTAS.md` ou na descrição do PR. Só vira `DECISOES.md` depois do ok do dono.

## 6. Checklist do dono ao convidar (GitHub)

- [ ] Convidar o colaborador com permissão **Write** (Settings → Collaborators).
- [ ] Ativar proteção da `main` (Settings → Branches): exigir Pull Request antes de merge, sem push direto.
- [ ] Preencher a tabela de frentes acima com a frente do novo colaborador.
- [ ] Confirmar que nenhum segredo está versionado no repo antes de o colaborador entrar.
- [ ] Ao fim da participação, remover o acesso em Settings → Collaborators.

---
_Combined work rules for the Noel Express repository — prepared at the owner's request on 2026-12-20._
