#!/bin/bash
set -euo pipefail
cd /build/target-check
echo 'OpenWrt JIDU6411 kernel integration check'
echo 'Compiler:'
aarch64-linux-gnu-gcc --version | head -1
echo 'Target profile:'
grep '^CONFIG_TARGET_qualcommbe_ipq95xx_DEVICE_.*=y$' ../base/.config
grep -E '^CONFIG_(QCOM_PPE|NF_FLOW_TABLE|NFT_FLOW_OFFLOAD|NET_SCH_CAKE|IFB|USB_IPHETH|USB_NET_RNDIS_HOST|USB_NET_CDC_NCM|NET_SWITCHDEV|NETFILTER_INGRESS)=' .config
sha256sum arch/arm64/boot/Image
echo "Kernel modules built: $(find . -name '*.ko' | wc -l)"
readelf -p .modinfo drivers/net/ethernet/qualcomm/ppe/qcom-ppe.ko | grep -E 'depends=|vermagic='
echo "Warnings: $(grep -c '^WARNING:' ../target-check.log || :)"
echo "Missing module description warnings: $(grep -c '^WARNING: modpost: missing MODULE_DESCRIPTION' ../target-check.log || :)"
bash /src/tests/modules.sh /build/target-check
echo 'No hardware tests, deployment, or flash image.'
