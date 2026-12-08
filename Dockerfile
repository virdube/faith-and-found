FROM node:22-alpine

WORKDIR /app

COPY package.json ./
COPY server.js ./
COPY src ./src
COPY public ./public

ENV NODE_ENV=production
# Point DATABASE_PATH at a mounted persistent volume on your host
# (Railway: attach a volume at /data; Render: attach a persistent disk at /data).
ENV DATABASE_PATH=/data/faithandfound.db

EXPOSE 3000
CMD ["node", "server.js"]
