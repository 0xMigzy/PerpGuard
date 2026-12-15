#!/bin/sh
# The production build: a static export into out/. The pages read the
# archive's JSON from public/data/ (written by `pnpm export:data`) in the
# browser; nothing is fetched at build time, so the build does not need it.
#
# PUBLIC_WEB_URL, when set, is the site's origin, used for absolute
# link-preview image URLs (metadataBase).
#
# ALWAYS A CLEAN BUILD: the output dirs and the incremental type-check cache
# go first, every time, here and in CI. A build that reused them once passed
# where a clean one failed.
set -eu
cd "$(dirname "$0")/.."
rm -rf .next out tsconfig.tsbuildinfo
exec node "$(readlink -f node_modules/next)/dist/bin/next" build
