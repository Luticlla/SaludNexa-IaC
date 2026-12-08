FROM node:26.13.1-slim

ENV NODE_ENV=production
ENV NODE_EXTRA_CA_CERTS=/srv/certificados/rds-global-bundle.pem
WORKDIR /srv

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY certificados ./certificados
COPY src ./src
COPY bd ./bd

USER node
EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PUERTO ?? 8000}/health`).then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "src/index.js"]
