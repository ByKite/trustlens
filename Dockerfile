FROM node:24-alpine AS web-builder

WORKDIR /build/web
COPY app/web/package.json app/web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY app/web/ ./
RUN npm run build

FROM node:24-alpine

WORKDIR /app/app

COPY app/package.json app/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY app/server.mjs app/inspector.mjs app/curated.json ./
COPY app/abi/ ./abi/
COPY --from=web-builder /build/public ./public
COPY skill/ /app/skill/

RUN chown -R node:node /app
USER node

ENV HOST=0.0.0.0
ENV PORT=4310
EXPOSE 4310

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4310/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
