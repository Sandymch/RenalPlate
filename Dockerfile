FROM nginx:alpine
RUN apk add --no-cache jq
COPY dist/ /usr/share/nginx/html/
ENV PORT=80
COPY scripts/frontend_release/nginx.conf /etc/nginx/conf.d/default.conf
COPY scripts/frontend_release/configure-firebase.sh /docker-entrypoint.d/40-configure-firebase.sh
RUN chmod +x /docker-entrypoint.d/40-configure-firebase.sh
EXPOSE 80
RUN nginx -t && nginx && wget -qO- http://127.0.0.1:80/ | grep -q firebase-config.js && nginx -s quit
