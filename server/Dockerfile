# The game server's image, for Fly.io (fly.toml at the repo root points here; server/README.md, "Deploy").
# Built with the repo root as its context, so it can take the BUILT game rules (src/sim.js and src/ai.js, made from
# src/sim/ and src/ai/ by src/build.sh, which the deploy workflow runs first) and src/VERSION. server/game-code.js
# loads them from ../src, so they go to /app/src beside /app/server. .dockerignore lets in nothing else.
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/*.js ./
COPY src/sim.js src/ai.js src/VERSION /app/src/
USER node
EXPOSE 8080
CMD ["node", "index.js"]
