# Build the client
FROM --platform=$BUILDPLATFORM node:22-alpine AS web
WORKDIR /src
COPY brand.json ./
COPY web/package.json web/package-lock.json* web/
RUN cd web && npm ci
COPY web/ web/
RUN cd web && npm run build

# Run the server
FROM node:22-alpine
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 APP_DATA=/data
WORKDIR /app
RUN addgroup -S -g 10001 app && adduser -S -D -H -u 10001 -G app app \
 && mkdir -p /data && chown app:app /data
COPY package.json brand.json ./
COPY server/ server/
COPY --from=web /src/web/dist web/dist
USER 10001
VOLUME /data
EXPOSE 8080
CMD ["node", "server/index.js"]
