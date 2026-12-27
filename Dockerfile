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
RUN install -d -o node -g node -m 0750 /data && command -v setpriv
COPY --from=builder /app/package.json ./
COPY --from=builder /app/dist/ ./dist/
COPY --from=builder /app/dist-server/ ./dist-server/
EXPOSE 7865
# A newly mounted volume hides the directory created in the image.
# Set its owner once at startup, then run the server unprivileged as PID 1.
ENTRYPOINT ["sh", "-ec", "if [ \"$(id -u)\" = 0 ]; then chown node:node /data; exec setpriv --reuid=node --regid=node --init-groups --no-new-privs \"$@\"; fi; exec \"$@\"", "--"]
CMD ["node", "dist-server/server.mjs"]
