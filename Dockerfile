# syntax=docker/dockerfile:1
# Stages: game (default, small), test (unit tests), e2e (browser tests with Chromium).
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# The game needs only two folders of three.js at run time.
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
 && cd node_modules/three && rm -rf src examples/fonts && find examples -mindepth 1 -maxdepth 1 ! -name jsm -exec rm -rf {} +

FROM node:24-slim AS tools
WORKDIR /app
ENV NODE_ENV=test
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

FROM tools AS test
COPY --chown=node:node . .
USER node
CMD ["npm", "test"]

# The browser comes before the game files, so a code change does not download it again.
FROM tools AS e2e
RUN apt-get update && apt-get install -y --no-install-recommends chromium fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
# Chromium in a container: no nested sandbox, drawing in software because there is no graphics card.
RUN printf '#!/bin/sh\nexec /usr/bin/chromium --no-sandbox --disable-dev-shm-usage --use-angle=swiftshader --enable-unsafe-swiftshader "$@"\n' > /usr/local/bin/chromium-in-docker \
 && chmod +x /usr/local/bin/chromium-in-docker
ENV CHROME_PATH=/usr/local/bin/chromium-in-docker E2E_SHOTS=/tmp/shots
COPY --chown=node:node . .
USER node
CMD ["node", "tests/e2e.mjs", "screens", "modes", "saves", "offline", "content", "v1saves", "career", "specials"]

# Just the Node program on a bare Alpine: no npm or other tools the game never uses.
FROM alpine:3 AS game
RUN adduser -D -u 1000 node && mkdir /data && chown node:node /data
COPY --from=deps /usr/local/bin/node /usr/local/bin/node
COPY --from=deps /usr/lib/libstdc++.so.6 /usr/lib/libgcc_s.so.1 /usr/lib/
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY server ./server
COPY shared ./shared
COPY public ./public
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5173 ALPENGLOW_DATA_DIR=/data
USER node
VOLUME /data
EXPOSE 5173
HEALTHCHECK --interval=30s --timeout=4s --start-period=15s --start-interval=1s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server/index.js"]
