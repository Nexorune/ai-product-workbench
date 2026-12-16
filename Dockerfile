# syntax=docker/dockerfile:1
# Public web deployment image for AI 产品工坊.
# Build context: outputs/product-manager-workbench
#
# The renderer (WorkbenchUi/out/renderer) is copied from the working tree, so build
# the UI locally first (tools/rebuild-desktop.command or `bun run package`).
# See docs/公网部署.md for the platform steps, required secrets and volume.

# ---- 1. Backend: Linux workbenchcore ----
FROM rust:1.95-bookworm AS backend
WORKDIR /src
COPY WorkbenchCore/ ./
# The repository toolchain file would make rustup pull extra components
# (rust-analyzer…) inside the build; this image already ships Rust 1.95.
RUN rm -f rust-toolchain.toml \
 && cargo build --release --locked -p workbench-app --bin workbenchcore

# ---- 2. Runtime: bun web host + static renderer ----
FROM oven/bun:1
WORKDIR /app
COPY --from=backend /src/target/release/workbenchcore /app/workbenchcore
COPY WorkbenchUi/out/renderer /app/WorkbenchUi/out/renderer
COPY WorkbenchUi/packages/web-host/src /app/WorkbenchUi/packages/web-host/src
COPY tools/start-workbench.ts /app/tools/start-workbench.ts
COPY docker-entrypoint.sh /app/docker-entrypoint.sh
COPY tools/deploy/runtime-package.json /app/package.json
RUN chmod +x /app/docker-entrypoint.sh /app/workbenchcore \
 && bun install --production

# PM_LOCAL_AUTH=false is the important line: no --local → real password + JWT.
# PM_ALLOW_REMOTE=true binds 0.0.0.0:${PORT} instead of loopback.
ENV PORT=8080 \
    PM_DATA_DIR=/data \
    PM_ALLOW_REMOTE=true \
    PM_LOCAL_AUTH=false \
    PM_WORKBENCHCORE_BIN=/app/workbenchcore \
    PM_STATIC_DIR=/app/WorkbenchUi/out/renderer

EXPOSE 8080
VOLUME ["/data"]
ENTRYPOINT ["/app/docker-entrypoint.sh"]
