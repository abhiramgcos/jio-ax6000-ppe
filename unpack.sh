#!/bin/bash
set -euo pipefail
bash /src/fetch.sh
cd /build
for i in base board ppe; do
  mkdir "$i"
  tar -xzf "input/j$i.tgz" --strip-components=1 -C "$i"
done
cd base
cat target/linux/generic/kernel-6.18
git apply --check --exclude=package/boot/uboot-tools/Makefile /build/input/jprofile.patch
grep -r -n 'CONFIG_QCOM_PPE' target/linux/qualcommbe/config* package/kernel/linux/modules/ | head -15
ls target/linux/qualcommbe/patches-6.18/03* |tail -8
