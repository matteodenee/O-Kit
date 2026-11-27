# Image de production du backoffice vendeur : build Vite puis service statique par nginx.

FROM node:24-alpine AS build
WORKDIR /app

# Les variables VITE_* sont figées dans le bundle au moment du build.
ARG VITE_BASE_PATH=/backoffice/
ARG VITE_KEYCLOAK_URL=https://dams5-07.students.polytech.lange.xyz
ARG VITE_KEYCLOAK_REALM=okit
ARG VITE_API_URL=https://dams5-07.students.polytech.lange.xyz
ENV VITE_BASE_PATH=$VITE_BASE_PATH \
    VITE_KEYCLOAK_URL=$VITE_KEYCLOAK_URL \
    VITE_KEYCLOAK_REALM=$VITE_KEYCLOAK_REALM \
    VITE_API_URL=$VITE_API_URL

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html/backoffice
EXPOSE 8080
