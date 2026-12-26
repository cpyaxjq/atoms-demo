# ====== Build Stage ======
FROM rust:1.83-slim AS builder

RUN apt-get update && apt-get install -y \
    pkg-config \
    libssl-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build

# Copy manifests first for better layer caching
COPY Cargo.toml ./
COPY src/ ./src/
COPY templates/ ./templates/
COPY migrations/ ./migrations/

# Build release binary
RUN cargo build --release

# ====== Runtime Stage ======
FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y \
    chromium \
    libssl3 \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Set Chromium path for sandbox
ENV CHROMIUM_PATH=/usr/bin/chromium
ENV SANDBOX_HEADLESS=true

WORKDIR /app

# Copy binary
COPY --from=builder /build/target/release/atoms-demo /app/atoms-demo

# Copy templates and migrations (embedded at compile time, but keep for reference)
COPY templates/ ./templates/
COPY migrations/ ./migrations/
COPY .env.example ./.env.example

# Create data directory
RUN mkdir -p /app/data

EXPOSE 8000

CMD ["/app/atoms-demo"]
