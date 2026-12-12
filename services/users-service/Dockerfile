FROM mcr.microsoft.com/dotnet/sdk:10.0-noble@sha256:aff8e56307cc2389d1b07d60a2d9512402361d445be6e24630e1edf89ae50bcd AS build
WORKDIR /src

COPY UsersService.slnx ./
COPY src/Users.Domain/Users.Domain.csproj src/Users.Domain/
COPY src/Users.Application/Users.Application.csproj src/Users.Application/
COPY src/Users.Infrastructure/Users.Infrastructure.csproj src/Users.Infrastructure/
COPY src/Users.Api/Users.Api.csproj src/Users.Api/
RUN dotnet restore src/Users.Api/Users.Api.csproj

COPY src/ src/
RUN dotnet publish src/Users.Api/Users.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0.16-noble@sha256:e4f02c02f087efd118ac2d279306df7ef2c686945dd9e42e53a5666564830cd7 AS runtime
WORKDIR /app
ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production

COPY --from=build /app/publish .
USER $APP_UID
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=4 \
    CMD ["bash", "-ec", "exec 3<>/dev/tcp/127.0.0.1/8080; printf 'GET /health HTTP/1.0\\r\\nHost: localhost\\r\\n\\r\\n' >&3; read -r proto status reason <&3; test \"$status\" = 200"]

ENTRYPOINT ["dotnet", "Users.Api.dll"]
