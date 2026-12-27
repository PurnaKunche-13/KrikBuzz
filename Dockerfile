FROM node:22-bookworm-slim AS dependencies
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY apps/api/prisma apps/api/prisma
RUN npm ci --include=dev --no-audit --no-fund
COPY apps apps
COPY packages packages
COPY tests/source-consistency.cjs tests/source-consistency.cjs
FROM dependencies AS api
RUN npm run build -w @krikbuzz/api
WORKDIR /app/apps/api
ENV NODE_ENV=production
EXPOSE 4000
CMD ["sh","-c","node scripts/migrate-deploy.cjs && exec node dist/main.js"]
FROM dependencies AS web
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w @krikbuzz/web
WORKDIR /app/apps/web
ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm","start"]

# Default Render Docker target. Compose continues to select the named api and web stages above.
FROM dependencies AS single
RUN apt-get update && apt-get install -y --no-install-recommends redis-server redis-tools tini && rm -rf /var/lib/apt/lists/*
COPY infra/single-site.sh /app/infra/single-site.sh
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build
ENV NODE_ENV=production
EXPOSE 10000
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["sh","infra/single-site.sh"]
