FROM node:20-bullseye as dependency-builder

WORKDIR /usr/src/build

RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*

RUN echo "unsafe-perm = true" > .npmrc

COPY . .

RUN npm install --legacy-peer-deps && npm rebuild sqlite3 --build-from-source


FROM dependency-builder as application-builder

ARG SKIP_BUILD

RUN if [ "$SKIP_BUILD" = "true" ]; then echo "SKIP BUILD"; else npm run build; fi

FROM dependency-builder as production-dependency-builder

# then we remove all dependencies we no longer need
RUN npm prune --production


# Debian 12 : le dépôt de sécurité de Debian 11 (bullseye), en fin de vie, ne
# sert plus ffmpeg ni ses dépendances. Les modules compilés plus haut sur
# Debian 11 y tournent : une glibc plus récente accepte les anciens.
FROM node:20-bookworm as final

# Create app directory
WORKDIR /usr/src/app

# Copy app source
COPY --from=application-builder /usr/src/build/build /usr/src/app/build
COPY --from=application-builder /usr/src/build/server-build /usr/src/app/server-build
COPY --from=production-dependency-builder /usr/src/build/node_modules /usr/src/app/node_modules
COPY --from=production-dependency-builder  /usr/src/build/package.json /usr/src/app/package.json
COPY --from=production-dependency-builder  /usr/src/build/package-lock.json /usr/src/app/package-lock.json

# yt-dlp récupère la piste audio des musiques YouTube ; ffmpeg répare leur
# durée, que Safari lit double sinon. YouTube change souvent : la dernière
# version est reprise à chaque construction, après vérification de sa somme.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/* \
  && case "$(dpkg --print-architecture)" in \
       arm64) file=yt-dlp_linux_aarch64 ;; \
       *) file=yt-dlp_linux ;; \
     esac \
  && cd /tmp \
  && url=https://github.com/yt-dlp/yt-dlp/releases/latest/download \
  && curl -fsSLO "$url/$file" \
  && curl -fsSLO "$url/SHA2-256SUMS" \
  && grep " $file\$" SHA2-256SUMS | sha256sum -c - \
  && install -m 755 "$file" /usr/local/bin/yt-dlp \
  && rm "$file" SHA2-256SUMS

ARG NODE_ENV="production"
ENV NODE_ENV="production"

EXPOSE 3000

CMD [ "node", "server-build/index.js" ]
