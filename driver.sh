#!/bin/bash
set -euo pipefail
cd /build/linux
test -f .patches-ok
export ARCH=arm64 CROSS_COMPILE=aarch64-linux-gnu-
make defconfig
scripts/config -e NET_SWITCHDEV -e BRIDGE -e NETFILTER -e NF_CONNTRACK -e NF_TABLES -e NF_FLOW_TABLE -e NF_FLOW_TABLE_INET -e NET_CLS_ACT -e NET_SCHED -e NET_CLS_FLOWER -e VLAN_8021Q -e DEBUG_FS -e QCOM_PPE -e PCS_QCOM_IPQ9574
make olddefconfig
grep -E '^CONFIG_QCOM_PPE=[my]$' .config
make -j8 drivers/net/ethernet/qualcomm/ppe/
cd drivers/net/ethernet/qualcomm/ppe
test -s qcom-ppe.o
aarch64-linux-gnu-readelf -h qcom-ppe.o | grep 'Machine:.*AArch64'
aarch64-linux-gnu-nm ppe_flowtable.o ppe_vp.o ppe_bridge.o > /build/ppe-symbols.txt
grep -q ' T ppe_flowtable_setup_tc$' /build/ppe-symbols.txt
grep -Ei ' [Tt] .*flow' /build/ppe-symbols.txt | sed -n '1,10p'
