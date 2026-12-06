FROM node@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c AS checked
WORKDIR /build
COPY task.mjs /build/task.mjs
RUN node --check task.mjs && printf 'build-only\n' > /build/build-only.txt

FROM node@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c
WORKDIR /app
COPY --from=checked /build/task.mjs /app/task.mjs
RUN mkdir -p /data && printf 'fixture\n' > /data/.initialized && chown -R 1000:1000 /data
USER 1000:1000
ENTRYPOINT ["node", "/app/task.mjs"]
