# Multi-stage build: the first stage installs the dependencies, the second runs the app.
#
# The builder stage uses node:20-slim, which is Debian-based. Inside the lab's Docker
# setup, DNS answers the IPv6 lookup for registry.npmjs.org with "no such name". Alpine's
# resolver then treats the whole name as missing, so npm ci on an alpine image downloads
# nothing, still exits 0, and the app fails at start with "Cannot find module 'express'".
# The dependencies are plain JavaScript, so a node_modules built on Debian runs on alpine.
FROM node:20-slim AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

FROM node:20-alpine

WORKDIR /app

# node_modules comes from the builder stage. .dockerignore leaves out any node_modules
# folder on your machine, so the image never depends on what you installed locally.
COPY --from=builder /app/node_modules ./node_modules
COPY package*.json ./

# Copy application source
COPY server.js ./
COPY public ./public/

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodeuser -u 1001

RUN chown -R nodeuser:nodejs /app
USER nodeuser

EXPOSE 3000
CMD ["node", "server.js"]
