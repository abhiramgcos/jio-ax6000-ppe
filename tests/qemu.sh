#!/bin/bash
set -euo pipefail
cd /build
aarch64-linux-gnu-gcc -Wall -Wextra -Werror -O2 -static /src/tests/flow-count.c -o flow-count
result=$(printf '%s\n' 'tcp [OFFLOAD]' 'udp [HW_OFFLOAD]' 'tcp [ASSURED]' 'tcp [OFFLOAD] [HW_OFFLOAD]' | qemu-aarch64 ./flow-count)
echo "$result"
test "$result" = "hardware=2 software=1 other=1"
test "$(qemu-aarch64 ./flow-count </dev/null)" = "hardware=0 software=0 other=0"
qemu-system-aarch64 -machine virt,dumpdtb=/build/virt.dtb -cpu cortex-a53 -nodefaults -display none -nic none
dtc -q -I dtb -O dts virt.dtb -o virt.dts
grep -q 'linux,dummy-virt' virt.dts
if grep -q 'qcom,ipq9574-ppe' virt.dts; then exit 1; fi
echo "PASS ARM64 accounting fixtures and QEMU virt device-tree check"
