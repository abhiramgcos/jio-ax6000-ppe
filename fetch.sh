#!/bin/bash
set -euo pipefail
mkdir -p /build/input
cd /build/input
while read -r sha name url; do
  if [[ ! -f "$name" ]]; then
    curl -fLSs --retry 3 "$url" -o "$name.part"
    echo "$sha  $name.part" | sha256sum -c -
    mv "$name.part" "$name"
  fi
  echo "$sha  $name" | sha256sum -c -
done < /src/sources.lock
