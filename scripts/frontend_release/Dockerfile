FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist/ /usr/share/nginx/html/
ENV PORT=3000
COPY scripts/frontend_release/nginx.conf /etc/nginx/templates/default.conf.template
EXPOSE 3000
