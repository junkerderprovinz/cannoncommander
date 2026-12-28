# The fixture server: the prototype's disks as a real tree, /mnt/user put together by mergerfs and Unraid's
# emhttp files in their usual places. Build context is testing/.
FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6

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
