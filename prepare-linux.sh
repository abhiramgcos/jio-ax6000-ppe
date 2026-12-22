#!/bin/bash
set -euo pipefail
cd /build/base
file=linux-6.18.60.tar.xz
mkdir -p dl
if [[ -f /build/input/$file ]]; then cp "/build/input/$file" "dl/$file"; fi
if [[ ! -f dl/$file ]]; then
  curl -fsSL --retry 3 "https://cdn.kernel.org/pub/linux/kernel/v6.x/$file" -o "dl/$file"
fi
sha=$(awk '/^LINUX_KERNEL_HASH-6.18.60 /{print $3}' target/linux/generic/kernel-6.18)
echo "$sha  dl/$file" | sha256sum -c -
mkdir /build/linux
tar -xf "dl/$file" -C /build/linux --strip-components=1
for d in target/linux/{generic,qualcommbe}/files; do
  if [[ -d "$d" ]]; then cp -a "$d/." /build/linux/; fi
done
export LC_ALL=C
for d in generic/backport generic/pending generic/hack qualcommbe/patches; do
  bash scripts/patch-kernel.sh /build/linux "target/linux/$d-6.18"
done
test ! -e /build/linux/.config
touch /build/linux/.patches-ok
