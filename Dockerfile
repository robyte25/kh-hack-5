FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium ca-certificates fonts-liberation && rm -rf /var/lib/apt/lists/*
ENV CHROME_PATH=/usr/bin/chromium PORT=3000
WORKDIR /app
COPY package.json server.mjs ./
RUN npm ci --omit=dev || npm install --omit=dev
CMD ["node", "server.mjs"]
