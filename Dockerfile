# syntax=docker/dockerfile:1
# Habit Assic — one image: ASP.NET Core API + the React SPA (served from wwwroot, single origin).
# Used by `docker compose` (compose.yaml) and by Cloud Run (docs/DEPLOYMENT.md).
#
#   docker build -t habit-assic .
#   docker run --rm --env-file .env habit-assic migrate      # apply database migrations + seed, then exit
#   docker run -p 8080:8080 --env-file .env habit-assic      # serve the app
#
# The session-cookie key ring is stored in PostgreSQL by default (table data_protection_keys).
# To keep it in a folder instead (Docker/VPS), set DATA_PROTECTION_KEYS_PATH to a mounted volume.

# ── 1. Frontend (Vite) ───────────────────────────────────────────────────────
FROM node:24-alpine AS web
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npx tsc --noEmit && npx vite build --outDir /out/wwwroot --emptyOutDir

# ── 2. Backend (.NET 10) ─────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api
WORKDIR /src
COPY backend/Directory.Build.props backend/HabitAssic.slnx backend/
COPY backend/src/HabitAssic.Api/HabitAssic.Api.csproj backend/src/HabitAssic.Api/
RUN dotnet restore backend/src/HabitAssic.Api/HabitAssic.Api.csproj
COPY backend/src/ backend/src/
RUN dotnet publish backend/src/HabitAssic.Api/HabitAssic.Api.csproj -c Release -o /app --no-restore -p:UseAppHost=false
COPY --from=web /out/wwwroot /app/wwwroot

# ── 3. Runtime ───────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=api /app .
# SQL migrations + seed for the `migrate` command (same files the Prisma CLI uses).
COPY database/migrations/ ./database/migrations/
COPY database/seed.sql ./database/seed.sql
ENV ASPNETCORE_HTTP_PORTS=8080 \
    APP_TIMEZONE=Asia/Jakarta
EXPOSE 8080
# Non-root user provided by the .NET base image.
USER $APP_UID
ENTRYPOINT ["dotnet", "HabitAssic.Api.dll"]
