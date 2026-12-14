# Multi-stage: install dependencies, run the tests, then a small non-root runtime image.
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js server.test.js ./
RUN npm test

FROM node:22-alpine AS runtime
ARG VERSION=1.0.0
LABEL org.opencontainers.image.title="cats-vs-dogs" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.authors="Achindra Sharma (2547105)"
ENV NODE_ENV=production PORT=3000 APP_VERSION=${VERSION}
WORKDIR /app
# The app runs with plain node: npm and yarn are removed to shrink the attack surface
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*
# Copying from the build stage forces the tests to pass before this image can exist
COPY --from=build --chown=node:node /src/package.json /src/server.js ./
COPY --from=build --chown=node:node /src/node_modules ./node_modules
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "server.js"]
