# Habit Assic — one container: ASP.NET Core API + the React SPA (served from wwwroot, single origin).
# Build: docker build -t habit-assic .
# Run:   docker run -p 8080:8080 --env-file .env -v habit-keys:/data/keys habit-assic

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
RUN dotnet publish backend/src/HabitAssic.Api/HabitAssic.Api.csproj -c Release -o /app --no-restore
COPY --from=web /out/wwwroot /app/wwwroot

# ── 3. Runtime ───────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=api /app .
# Session cookies are encrypted with this key ring: mount a persistent volume here,
# otherwise every restart/redeploy signs everyone out.
RUN mkdir -p /data/keys && chown "$APP_UID" /data/keys
ENV ASPNETCORE_HTTP_PORTS=8080 \
    DATA_PROTECTION_KEYS_PATH=/data/keys \
    APP_TIMEZONE=Asia/Jakarta
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "HabitAssic.Api.dll"]
