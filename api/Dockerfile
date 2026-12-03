FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production

# package*.json first, so the dependency layer is cached between builds.
COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --retries=5 \
  CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node", "src/index.js"]
