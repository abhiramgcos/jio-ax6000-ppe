#!/bin/bash
set -euo pipefail
cd "$1"
test -s arch/arm64/boot/Image
test -s Module.symvers
for m in qcom-ppe nf_flow_table nft_flow_offload sch_cake ifb ipheth rndis_host cdc_ncm; do
    path=$(find drivers net -name "$m.ko" -type f -print -quit)
    test -n "$path" || { echo "Missing module $m"; exit 1; }
    readelf -h "$path" | grep -q 'Machine:.*AArch64'
    readelf -p .modinfo "$path" | grep -q 'vermagic=6.18.60 '
    sha256sum "$path"
done
readelf -Ws drivers/net/ethernet/qualcomm/ppe/qcom-ppe.ko | grep -E 'ppe_flowtable_setup_tc$'
echo 'PASS ARM64 kernel and eight expected modules'
