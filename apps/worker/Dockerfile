FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/worker/package.json apps/worker/tsconfig.json ./apps/worker/

RUN npm ci --ignore-scripts --workspace=@kart/shared --workspace=@kart/worker

COPY packages/shared/src ./packages/shared/src
COPY apps/worker/src ./apps/worker/src

RUN npm run build --workspace=@kart/shared && npm run build --workspace=@kart/worker

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/worker/package.json ./apps/worker/

RUN npm ci --ignore-scripts --omit=dev --workspace=@kart/shared --workspace=@kart/worker && npm cache clean --force

COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/worker/dist ./apps/worker/dist

CMD ["node", "apps/worker/dist/index.js"]
