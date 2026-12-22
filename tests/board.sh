#!/bin/bash
set -euo pipefail
cd /build
dts=base/target/linux/qualcommbe/dts/ipq9554-jiorouter-ax6000-jidu6411.dts
cpp -nostdinc -undef -D__DTS__ -x assembler-with-cpp -I linux/include -I linux/arch/arm64/boot/dts/qcom -I linux/arch/arm64/boot/dts "$dts" > jio.dts
dtc -@ -I dts -O dtb -o jio.dtb jio.dts 2>dtc.log || { tail -20 dtc.log; exit 1; }
test "$(fdtget jio.dtb / compatible)" = "jiorouter,ax6000-jidu6411 qcom,ipq9574"
dtc -q -I dtb -O dts jio.dtb > jio-compiled.dts
grep -q 'qcom,ipq9574-ppe' jio-compiled.dts
for port in wan lan1 lan2 lan3 lan4; do grep -q "label = \"$port\"" jio-compiled.dts; done
echo "PASS JIDU6411 model, PPE and five port labels"
