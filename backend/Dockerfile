# Production-hardened Node.js 24 Alpine image for PulseMesh API & Socket.IO cluster nodes
FROM node:24-alpine

WORKDIR /app

# Install production dependencies only using clean lockfile resolution
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --legacy-peer-deps

# Copy modular monolith source and entrypoint
COPY src ./src
COPY server.js ./server.js

# Drop root privileges for runtime container hardening
USER node

EXPOSE 5000

HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
