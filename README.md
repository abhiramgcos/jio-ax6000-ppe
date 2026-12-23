# Jio AX6000 native PPE lab

Native PPE development for the JIDU6411 variant of the JIDU6J11 family. The ARM64 integration build linked Linux 6.18.60 and 91 modules, including qcom-ppe. [Kernel test report](reports/arm64-kernel.txt). A separate [NetUI overlay](netui/README.md) displays both routers from a dashboard hosted on the access point.

There is no router deployment step. The cross-compiled test modules have no demonstrated ABI match with any installed firmware. Do not install them on a running router.

## Run locally

From the repository root in PowerShell with Docker Desktop in Linux container mode, use a new named volume for each clean build. A fresh volume will download the pinned inputs. The source mount is read-only. No router connection or credentials are needed.

```powershell
docker build -t jio-ppe:dev .
$volume = "jio-ppe-" + [guid]::NewGuid().ToString("N")
docker volume create $volume
docker run --rm --cpus 9 --memory 11g --mount "type=volume,source=$volume,target=/build" --mount "type=bind,source=$PWD,target=/src,readonly" jio-ppe:dev bash /src/build.sh
```

The scripts verify archive hashes, generate the OpenWrt profile, prepare the patched Linux tree, compile the board device tree and cross-compile the PPE directory using Debian's AArch64 GCC and Linux ARM64 defconfig. Kernel configuration is independent of OpenWrt's generated package configuration. Docker stores logs, source trees and objects in the volume. The repository contains only the porting changes and build inputs, including source URLs and checksums.

## Kernel integration and package builds

After the initial build above, reuse the same volume. The first command tests kernel linkage under the OpenWrt target configuration using Debian's ARM64 compiler. The second starts a longer OpenWrt toolchain and APK build using a separate tree. Run each command from the repository root.

```powershell
$mount = "type=bind,source=$PWD,target=/src,readonly"
$data = "type=volume,source=$volume,target=/build"
docker run --rm --cpus 9 --memory 11g --mount $data --mount $mount jio-ppe:dev bash -c 'bash /src/target-check.sh >/build/target-check.log 2>&1 && bash /src/tests/report.sh'
docker run --rm --cpus 9 --memory 11g --mount $data --mount $mount jio-ppe:dev bash /src/openwrt-packages.sh
```

The integration pass merges the generic, platform, subtarget and package configuration layers. It leaves PPE modular so that OpenWrt can collect the driver for kmod-qcom-ppe. The package job writes /build/openwrt-status and per-stage logs to the volume. It retries a failed parallel build serially. A successful test kernel build alone does not validate the packaging stage.

## Sources and changes

- [OpenWrt r38465](https://github.com/openwrt/openwrt/commit/2ccaccdb98f8d37eda9830e455e4a4d10834a369) with Linux 6.18.60, plus [Jio overlay](https://github.com/d2e/jiorouter-ax6000-patches/tree/04f96cbf5e59c550884387e5ed8a1c110dd26840) for board-specific EDMA, crypto and Wi-Fi changes.
- [Upstream Jio device support](https://github.com/openwrt/openwrt/pull/26498) backported without an unrelated uboot-tools package release bump. JIDU6411 is a compile target inferred from the requested R6411. Confirm the physical variant, calibration identifier, storage layout and bootloader before planning any install.
- [PPE RFC 24178](https://github.com/openwrt/openwrt/pull/24178) pinned by sources.lock. The port takes 41 platform patches and four generic patch files. It uses native switchdev and netfilter flow tables. No proprietary NSS firmware is included.
- Patch 0519-99 moves the next receive-buffer lookup ahead of all branch exits, including dropped virtual-port frames. Patch 0522 converts both forward-path lookups to the kernel's net_device_path_ctx API.
- Driver selection includes CAKE, IFB and USB networking in the OpenWrt seed. The integration test checks ELF architecture, release string and the PPE traffic-control entry point. The kernel's stripped metadata configuration resulted in 91 missing module description warnings at modpost. No unresolved symbols were reported.

## Validation and limits

The clean local run produced an AArch64 relocatable object at /build/linux/drivers/net/ethernet/qualcomm/ppe/qcom-ppe.o with ppe_flowtable_setup_tc present. The device-tree test checks the compatible string, PPE node and five Ethernet port labels. QEMU user mode runs synthetic connection tracking fixtures through a static ARM64 counter. QEMU system mode dumps the generic virt device tree and confirms the absence of the Qualcomm PPE device. Neither test boots a Jio image or measures hardware acceleration.

OpenWrt configuration reported optional feed dependency warnings. The ARM64 defconfig reported an RFKILL value warning. Device-tree compilation reported shared peripheral addresses and interrupt provider warnings. The build accepts offsets and context fuzz in upstream patches. Review these and run full OpenWrt target builds before any hardware experiment.

## Next validation gates

1. Build with the actual OpenWrt toolchain and target kernel configuration, check module linkage, firmware packages, flash layout, memory footprint and recovery. Keep generated images private and offline.
2. Verify restoration of the two routers separately. Keep all settings, themes and LED customizations outside Git. Never restore a generic archive over a different board.
3. Only with separate hardware-test authorization, test wired forwarding first. Compare disabled, software and hardware flow paths using traffic counters, hardware entries, CPU load and bidirectional throughput. Check DHCP, IPv4 NAT, IPv6, VLAN isolation and link resets.
4. Keep the shaped wired Internet path out of any bypass. Verify CAKE counters under load in both directions before considering acceleration for a production flow. Test wireless virtual ports, roaming, client isolation and USB routing separately. Treat L2 switching and WAN NAT as distinct tests.

No claim of hardware throughput or operating stability follows from the compile tests.
