FROM nginx:stable-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY public /usr/share/nginx/html

COPY docker/restore-course-assets.sh /usr/local/bin/restore-course-assets
RUN sh /usr/local/bin/restore-course-assets /usr/share/nginx/html/course-materials
