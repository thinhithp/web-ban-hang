FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3080 \
    NODE_OPTIONS=--max-old-space-size=128

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node . .

RUN mkdir -p /app/data /app/uploads /app/exports && chown -R node:node /app

USER node

EXPOSE 3080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3080/api/health || exit 1

CMD ["node", "server.js"]
