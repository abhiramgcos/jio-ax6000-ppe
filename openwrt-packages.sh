#!/bin/bash
# Continue from the staged board tree. Does not invoke world or target/install.
set -euo pipefail
cd /build/base
jobs=${JOBS:-8}
[[ "$jobs" =~ ^[1-9][0-9]*$ ]]
exec 9>/build/openwrt-build.lock
flock -n 9 || { echo 'Already running'; exit 1; }
export CURL_OPTIONS="--speed-limit 1024 --speed-time 90 --connect-timeout 15"
export DOWNLOAD_MIRROR="https://sources.cdn.openwrt.org"
status=/build/openwrt-status
step=preflight
trap 'echo "failed $step at $(date -u +%FT%TZ)" > "$status"' ERR
grep -qx CONFIG_TARGET_qualcommbe_ipq95xx_DEVICE_jiorouter_ax6000-jidu6411=y .config
grep -qx '# CONFIG_QCOM_PPE is not set' target/linux/qualcommbe/config-6.18
grep -qx CONFIG_PACKAGE_kmod-qcom-ppe=y .config
test -f target/linux/qualcommbe/patches-6.18/0522-jio-use-forward-path-context.patch
for step in tools/install toolchain/install target/linux/compile package/kernel/linux/compile; do
    echo "building $step at $(date -u +%FT%TZ)" | tee "$status"
    log="/build/openwrt-${step//\//-}.log"
    if ! make -j"$jobs" "$step" V=s > "$log" 2>&1; then
        echo "Retrying $step serially" | tee -a "$status"
        make -j1 "$step" V=s >> "$log" 2>&1
    fi
done
step=verify
shopt -s nullglob
trees=(build_dir/target-aarch64*/linux-qualcommbe_ipq95xx/linux-6.18.60)
test "${#trees[@]}" = 1
bash /src/tests/modules.sh "${trees[0]}"
for pkg in qcom-ppe sched-cake ifb nft-offload usb-net-rndis usb-net-cdc-ncm usb-net-ipheth; do
    path=$(find bin -name "kmod-$pkg-[0-9]*.apk" -print -quit)
    test -n "$path"
    sha256sum "$path"
done
echo "verified kernel packages $(date -u +%FT%TZ)" | tee "$status"
