FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN apk add --no-cache --virtual .build-deps python3 make g++ \
    && npm_config_nodedir=/usr/local npm ci --omit=dev \
    && npm cache clean --force \
    && apk del .build-deps
COPY server.js sync.js ./
COPY lib ./lib
COPY scripts/claim-legacy.js ./scripts/claim-legacy.js
COPY data ./data
COPY interview ./interview
COPY public ./public
COPY docker/restore-course-assets.sh /usr/local/bin/restore-course-assets
RUN sh /usr/local/bin/restore-course-assets /app/public/course-materials
USER node
EXPOSE 3000
CMD ["node", "server.js"]
