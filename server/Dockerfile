# Build context is this directory: docker build server
FROM oven/bun:1.4.5-slim
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY src ./src
USER bun
ENV PORT=8080
EXPOSE 8080
CMD ["bun", "src/main.ts"]
