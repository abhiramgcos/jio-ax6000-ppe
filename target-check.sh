#!/bin/bash
# Fast kernel integration pass with the host's cross compiler. No packaging.
set -euo pipefail
export LC_ALL=C ARCH=arm64 CROSS_COMPILE=aarch64-linux-gnu-
cd /build/base
k=/build/target-check
test -f /build/linux/.patches-ok
if [[ ! -e "$k" ]]; then
    cp -a /build/linux "$k"
    make -s -C "$k" mrproper
    touch "$k/.source-ready"
fi
test -f "$k/.source-ready"
scripts/kconfig.pl + + target/linux/generic/config-6.18 target/linux/qualcommbe/config-6.18 target/linux/qualcommbe/ipq95xx/config-default > "$k/.config.target"
awk '/^(#[[:space:]]+)?CONFIG_KERNEL/{sub("CONFIG_KERNEL_","CONFIG_");print}' .config >> "$k/.config.target"
printf '%s\n' '# CONFIG_KALLSYMS_ALL is not set' CONFIG_KALLSYMS_UNCOMPRESSED=y >> "$k/.config.target"
scripts/package-metadata.pl kconfig tmp/.packageinfo .config 6.18 > "$k/.config.override"
scripts/kconfig.pl 'm+' + "$k/.config.target" /dev/null "$k/.config.override" > "$k/.config"
cd "$k"
make olddefconfig
for mod in QCOM_PPE NF_FLOW_TABLE NFT_FLOW_OFFLOAD NET_SCH_CAKE IFB USB_IPHETH USB_NET_RNDIS_HOST USB_NET_CDC_NCM; do
    grep -x "CONFIG_$mod=m" .config || { echo "Unexpected setting $mod"; exit 1; }
done
make -j${JOBS:-7} Image modules
bash /src/tests/modules.sh "$k"
