# Титры — сайт для телефонов. Тот же сервер, что в программе для Windows, только в Linux:
# распознавание (whisper.cpp + отделение голоса) и рендер роликов идут на сервере.
# Образ собирает GitHub Actions (.github/workflows/web.yml) и кладёт в ghcr.io.
# Запуск: TITRY_CODES=код1,код2, данные в томе /data. Подробно — deploy/README.md.

# ---- whisper.cpp (распознаватель) ----
FROM ubuntu:24.04 AS whisper
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake git ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ARG WHISPER_VERSION=v1.9.6
RUN git clone --depth 1 --branch ${WHISPER_VERSION} https://github.com/ggml-org/whisper.cpp /src \
 && cmake -S /src -B /src/build -DCMAKE_BUILD_TYPE=Release -DGGML_NATIVE=OFF -DGGML_BACKEND_DL=ON \
      -DGGML_CPU_ALL_VARIANTS=ON -DBUILD_SHARED_LIBS=ON -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF \
      -DCMAKE_BUILD_RPATH='$ORIGIN' -DCMAKE_INSTALL_RPATH='$ORIGIN' \
 && cmake --build /src/build --config Release -j"$(nproc)" --target whisper-cli \
 && mkdir -p /out && cp -a /src/build/bin/whisper-cli /out/ \
 && find /src/build -name '*.so*' -exec cp -a {} /out/ \;

# ---- окно сайта, ролик Remotion, браузер для рендера ----
FROM node:22-bookworm AS build
WORKDIR /app
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 ONNXRUNTIME_NODE_INSTALL=skip
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && node scripts/fetch-chrome.mjs \
 && npm prune --omit=dev \
 && rm -f node_modules/onnxruntime-node/bin/napi-v*/linux/x64/libonnxruntime_providers_cuda.so \
          node_modules/onnxruntime-node/bin/napi-v*/linux/x64/libonnxruntime_providers_tensorrt.so

# ---- то, что работает на сервере ----
FROM ubuntu:24.04
# библиотеки для Chrome Headless Shell (рендер) + шрифты для эмодзи
RUN apt-get update && apt-get install -y --no-install-recommends \
      libnss3 libdbus-1-3 libatk1.0-0t64 libgbm1 libasound2t64 libxrandr2 libxkbcommon0 libxfixes3 libxcomposite1 \
      libxdamage1 libatk-bridge2.0-0t64 libpango-1.0-0 libcairo2 libcups2t64 libgomp1 fonts-noto-color-emoji fonts-dejavu-core \
      ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*
COPY --from=node:22-bookworm-slim /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server ./server
COPY --from=build /app/engine ./engine
COPY --from=build /app/dist/ui ./res/ui
COPY --from=build /app/dist/remotion-bundle ./res/remotion-bundle
COPY --from=build /app/vendor/chrome ./res/chrome
COPY --from=whisper /out ./res/bin/whisper
LABEL org.opencontainers.image.source=https://github.com/kirillvolosik-hash/TitryStudio
ENV NODE_ENV=production TITRY_WEB=1 TITRY_RES=/app/res TITRY_DATA=/data HOST=0.0.0.0 PORT=8080
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server/server.mjs"]
