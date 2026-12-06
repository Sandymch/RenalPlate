FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
RUN apk add --no-cache jq
COPY --from=builder /app/dist/ /usr/share/nginx/html/
ENV PORT=3000
COPY scripts/frontend_release/nginx.conf /etc/nginx/templates/default.conf.template
COPY scripts/frontend_release/configure-firebase.sh /docker-entrypoint.d/40-configure-firebase.sh
RUN chmod +x /docker-entrypoint.d/40-configure-firebase.sh
EXPOSE 3000
