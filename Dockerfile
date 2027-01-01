FROM node:22-slim AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY . .
ARG GIT_REV
RUN npm run build && npm run build:server

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOME=/data TTS_CACHE_DIR=/data/tts HOST=0.0.0.0 PORT=7865
RUN install -d -o node -g node -m 0700 /data && command -v setpriv
COPY --from=builder /app/package.json ./
COPY --from=builder /app/dist/ ./dist/
COPY --from=builder /app/dist-server/ ./dist-server/
EXPOSE 7865
# A volume mounted at /data hides the image directory. Restrict only the mount
# root and drop all supplementary groups and capabilities before running Node.
ENTRYPOINT ["sh", "-ec", "umask 077; test -d /data && test ! -L /data || exit 1; if [ \"$(id -u)\" = 0 ]; then chown node:node /data; chmod 0700 /data; exec setpriv --reuid=node --regid=node --clear-groups --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs \"$@\"; fi; exec \"$@\"", "--"]
CMD ["node", "dist-server/server.mjs"]
