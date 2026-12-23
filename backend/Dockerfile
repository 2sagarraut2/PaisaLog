# ---- build stage ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig*.json nest-cli.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# ---- runtime stage ----
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S app && adduser -S app -G app \
 && npm install -g prisma@6.19.3 --no-audit --no-fund   # CLI for `migrate deploy` at boot
COPY --from=build --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/dist ./dist
COPY --from=build --chown=app:app /app/prisma ./prisma
COPY --chown=app:app package.json ./
USER app
EXPOSE 3000
# Apply pending migrations, then start. Scale replicas behind a load balancer;
# only the BullMQ-style cron worker (recurring/run) should run on one replica.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
