#!/bin/bash
set -euo pipefail
cd /build/base
# Omit only the unrelated uboot-tools release number bump (8 -> 9 vs 3).
git apply --exclude=package/boot/uboot-tools/Makefile ../input/jprofile.patch
git apply ../board/patches/package/kernel/linux/0001-*.patch
cp ../board/patches/package/kernel/mac80211/patches/ath11k/*.patch package/kernel/mac80211/patches/ath11k/
q=target/linux/qualcommbe
g=target/linux/generic/hack-6.18
cp ../board/patches/$q/patches-6.18/*.patch "$q/patches-6.18/"
cp ../ppe/$g/{767-net-flow-offload*,768-net-ppp*,769-net-ip6*,901-debloat_sock_diag.patch} "$g/"
series=(../ppe/$q/patches-6.18/05*.patch)
[[ ${#series[@]} == 41 ]]
cp "${series[@]}" "$q/patches-6.18/"
# Advance next_skb even when the virtual-port RX path skips a frame.
cp /src/0519-99-*.patch "$q/patches-6.18/"
cp /src/0522-jio-*.patch "$q/patches-6.18/"
# Leave module selection to kmod-qcom-ppe. A built-in would take
# precedence over the package override and leave no .ko to package.
grep -qx '# CONFIG_QCOM_PPE is not set' "$q/config-6.18"
cp /src/kernel.seed .config
make defconfig
grep '^CONFIG_TARGET_qualcommbe_ipq95xx_DEVICE_jiorouter_ax6000-jidu6411=y$' .config
grep '^CONFIG_PACKAGE_kmod-nft-offload=y$' .config
grep '^CONFIG_PACKAGE_kmod-qcom-ppe=y$' .config
