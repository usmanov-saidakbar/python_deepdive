FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.js sync.js ./
COPY lib ./lib
COPY data ./data
COPY public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
