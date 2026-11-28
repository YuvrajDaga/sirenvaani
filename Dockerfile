# Stage 1: test and build the React app
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm test && npm run build

# Stage 2: small Node server on port 3000 (app + /api). Starts fine with no keys.
FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY server ./server
COPY --from=build /app/dist ./dist
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "server.js"]
