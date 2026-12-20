# infra

Infraestrutura **local** e arquivos de empacotamento. Nada aqui publica ou cria conta em serviço algum.

| Arquivo | Para quê |
|---|---|
| `docker-compose.yml` | Postgres local (as migrações são aplicadas com `pnpm --filter @noel/db migrar`) |
| `worker.Dockerfile` | Imagem do worker (Node 22 + ffmpeg), portátil para qualquer hospedagem |

## Uso local

```bash
pnpm infra:up
```

```bash
pnpm infra:down
```

No desenvolvimento, o storage é uma pasta local (`STORAGE_PROVEDOR=disco` no `.env`), sem emulador de S3.

## Hospedagem de produção

**Em aberto — decisão do dono.** Opções, prós e contras em `docs/plano-de-trabalho.md`, §5.6. O código não depende da escolha: web é um app Next.js padrão, o worker é a imagem acima, e o storage fala a API S3.
