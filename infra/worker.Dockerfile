# Imagem do worker de renderização (Node 22 + ffmpeg). A mesma imagem serve aos dois modos:
#   - Cloud Run (produção, D-005): modo HTTP, padrão desta imagem (src/servidor-http.ts)
#   - laço contínuo (local/alternativa): docker run ... noel-worker node --import tsx src/index.ts
# Build a partir da raiz do repo (passo a passo em docs/deploy.md):
#   docker build -f infra/worker.Dockerfile -t noel-worker .
FROM node:22-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/worker ./apps/worker
# Só a definição dos roteiros (JSON). Mídia (master, stems, trilha) fica no bucket do Supabase
# e é baixada e cacheada pela instância (o .dockerignore barra áudio e vídeo).
COPY assets ./assets

RUN pnpm install --frozen-lockfile --filter @noel/worker...

ENV NODE_ENV=production \
    STORAGE_PROVEDOR=supabase \
    CACHE_PASTA=/tmp/noel-cache \
    PORT=8080
USER node
WORKDIR /app/apps/worker
# node direto (sem pnpm na frente) para o SIGTERM do Cloud Run chegar ao processo.
CMD ["node", "--import", "tsx", "src/servidor-http.ts"]
