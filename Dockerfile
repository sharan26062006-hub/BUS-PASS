# Production Dockerfile for Google Cloud Run (TN BUS SEVAI)
FROM node:22-slim

WORKDIR /app

# Install dependencies (including build tools for Vite + Tailwind production bundle)
COPY package.json ./
RUN npm install --legacy-peer-deps --no-audit --no-fund

# Copy application source
COPY . .

# Build frontend production bundle into /app/dist
RUN npm run build && npm prune --omit=dev

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

CMD ["npm", "run", "start"]
