# Stage 1: Build React frontend
FROM node:22-alpine AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Build Spring Boot backend with embedded static frontend
FROM maven:3.9-eclipse-temurin-21-alpine AS backend-build
WORKDIR /app/backend
COPY backend/pom.xml ./
RUN mvn dependency:go-offline -B
COPY backend/src ./src
COPY --from=frontend-build /app/frontend/dist ./src/main/resources/static
RUN mvn package -DskipTests -B

# Stage 3: Clean runtime (starts with empty database, no user family data included)
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
COPY --from=backend-build /app/backend/target/family-tree-backend-1.0.0.jar ./app.jar
RUN mkdir -p /app/data /app/projects
ENV PORT=8080 \
    H2_CONSOLE_ENABLED=false \
    KINGRAPH_DB_PATH=/app/data/familytree \
    KINGRAPH_PROJECTS_DIR=/app/projects
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
