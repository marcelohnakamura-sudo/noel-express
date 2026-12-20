# Imagem do worker de renderização (Node 22 + ffmpeg).
# Build a partir da raiz do repo:  docker build -f infra/worker.Dockerfile -t noel-worker .
FROM node:22-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/worker ./apps/worker

RUN pnpm install --frozen-lockfile --filter @noel/worker...

ENV NODE_ENV=production
USER node
CMD ["pnpm", "--filter", "@noel/worker", "start"]
