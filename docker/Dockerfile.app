# API + WebSocket server in one process on one port (used by the live demo on Render).
#   docker build -f docker/Dockerfile.app .
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@9.0.0 --activate
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
ENV NODE_ENV=production
USER node
WORKDIR /app/apps/ws
EXPOSE 8080
CMD ["pnpm", "start:combined"]
