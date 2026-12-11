# Imagem única de produção: o Spring Boot serve a API (/api) e o frontend Angular já compilado.
# Uso: docker build -t assistente-cg . && docker run -p 8080:8080 --env-file .env assistente-cg

# 1) Frontend
FROM node:22-alpine AS web
WORKDIR /web
ENV NG_CLI_ANALYTICS=false
COPY frontend/package.json frontend/package-lock.json frontend/.npmrc ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npx ng build

# 2) Backend (testes rodam no desenvolvimento/CI, não no build da imagem)
FROM maven:3-eclipse-temurin-21 AS api
WORKDIR /api
COPY backend/pom.xml ./
RUN mvn -B -q -Dmaven.test.skip=true dependency:go-offline || true
COPY backend/src/main src/main
COPY --from=web /web/dist/frontend/browser/ src/main/resources/static/
RUN mvn -B -q -Dmaven.test.skip=true package && cp target/assistente-cg-*.jar app.jar

# 3) Execução
FROM eclipse-temurin:21-jre
RUN groupadd --system app && useradd --system --gid app --home /app app
WORKDIR /app
COPY --from=api /api/app.jar app.jar
USER app
# Porta: $PORT (Render) ou 8080.
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-XX:+ExitOnOutOfMemoryError", "-jar", "/app/app.jar"]
