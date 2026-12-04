# The fixture server: the prototype's disks as a real tree, /mnt/user put together by mergerfs and Unraid's
# emhttp files in their usual places. Build context is testing/.
FROM node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg mergerfs fuse3 \
 && rm -rf /var/lib/apt/lists/*

COPY generate /testing/generate
COPY emhttp /testing/emhttp
COPY fixture /testing/fixture
COPY container/entrypoint.sh /testing/entrypoint.sh

VOLUME /fixture
ENTRYPOINT ["/bin/sh", "/testing/entrypoint.sh"]
CMD ["sleep", "infinity"]
