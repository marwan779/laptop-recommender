FROM golang:1.24-alpine AS builder

WORKDIR /app

COPY go.mod go.sum* ./

COPY . .
RUN go mod tidy && CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/notifications-service ./cmd/server


FROM alpine:3.21 AS runner

RUN addgroup -g 10001 -S app \
    && adduser -u 10001 -S -G app app \
    && apk add --no-cache ca-certificates wget

WORKDIR /app
COPY --from=builder --chown=app:app /out/notifications-service ./notifications-service

USER app

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1

ENTRYPOINT ["./notifications-service"]
