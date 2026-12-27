FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json index.html ./
COPY --chown=node:node src ./src
COPY --chown=node:node scripts/serve.mjs scripts/ibkr.mjs scripts/robinhood.mjs ./scripts/
RUN mkdir -p /data && chown node:node /data && chmod 700 /data
USER node
ENV HOST=0.0.0.0 PORT=4173 JOURNAL_STORAGE=server DATA_DIR=/data
EXPOSE 4173
CMD ["node","scripts/serve.mjs"]
