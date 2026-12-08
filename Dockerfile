FROM node:20-slim

# ffmpeg video -> sticker çevirməsi üçün lazımdır
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg git ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY . .
RUN mkdir -p temp sessions

ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "index.js"]
