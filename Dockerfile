FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY server.mjs ./
COPY lib ./lib
COPY public ./public
ENV PORT=8080 CONSENTPROOF_DATA=/app/data
VOLUME ["/app/data"]
EXPOSE 8080
CMD ["node", "server.mjs"]
