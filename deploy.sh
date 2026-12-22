#!/bin/bash
# Copy the site to the NAS. nginx serves the folder directly, so there is nothing to restart.
set -euo pipefail
cd "$(dirname "$0")"

node --test
DEST=/volume1/docker/sun.zfleeman.com
COPYFILE_DISABLE=1 tar --no-xattrs -C site -cf - . | ssh -T syn "mkdir -p $DEST && tar -C $DEST -xf -"
echo "Deployed to $DEST"
