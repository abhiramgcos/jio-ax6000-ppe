# NetUI gateway overview

The animated map shows each physical LAN port, including disconnected ports and the inter-router link. Select a port to open its details. Wi-Fi previews show the serving radio's signal reading in dBm.

When the gateway identifies exactly one wired device named `Tplinkextender`, the map draws a third node at its learned port. Other addresses on that port are grouped under the extender unless directly associated to a monitored radio. This is an inference. The extender does not report station membership, wireless link speed or signal. Its branch shows the shared Ethernet rate. The LAN client count excludes this group, while the LAN traffic total includes its port.

Each LAN and radio preview ranks up to five clients by combined upload and download over the latest sample. The detailed lists keep every mapped client. DHCP reservations and leases supply names, with NetUI names and MAC addresses as fallbacks. Wi-Fi uses station byte counters and the transmit link rate. Ethernet shows the router port speed, which can differ from the link negotiated behind a switch.

## Per-device counters on OpenWrt

For both routers build `lan-count.c` with the matching OpenWrt target compiler using `-Os -Wall -Wextra -s`. Install the executable as `/usr/sbin/netui-lan-count` and install `lan-count.init` as `/etc/init.d/netui-lan-count`, both mode 755. Enable and start that service. Install `clients.uc` under `/usr/share/ucode/netui/`. Back up the original `bridge.uc` there and replace its `return { hosts: values(seen) };` with `return require('netui.clients').enrich(values(seen));` then reload rpcd. This uses the existing authenticated bridge methods. Recheck the overlay after package upgrades. To revert, restore the saved bridge module, reload rpcd and stop and disable the helper.

The helper watches lan1 through lan4 while bridge status is being requested. It closes the sockets after 12 seconds without a request. It reads only Ethernet headers and frame lengths. Counters stay in RAM. Source MAC identifies upload and unicast destination MAC identifies download. Broadcast downloads and traffic switched outside the router are excluded. Dropped samples, counter resets and missing telemetry produce dashes. The first reading can take several seconds.

Topology samples interface byte counters every two seconds. Blue dots move toward clients and teal dots toward the gateway. Dot speed and width scale logarithmically with measured traffic. Idle directions stop and missing or reset counters show a dash. The map respects reduced motion preferences.

LAN totals exclude the inter-router cable, which has its own rates. Interface traffic includes local transfers and broadcasts, even on radios with no associated clients. Each group previews up to five devices. Select LAN or a Wi-Fi band to jump to the full list. Device details refresh every ten seconds.

This frontend overlay targets [NetUI v0.7.3](https://github.com/msjonker/netui/tree/v0.7.3). It uses the existing, authenticated NetUI RPC client. Credentials and router addresses are not embedded in the source.

When a monitored device matches the host's LAN default gateway, its interfaces supply the WAN status, routes, addresses, DNS, counters and transfer rates. A separate section shows each unit's system load, memory, storage, port status, learned Ethernet addresses, Wi-Fi radio parameters and station rates. The host remains the target for NetUI configuration forms. The two LuCI links open the corresponding routers. Without a matching device the original dashboard remains available.

WAN up means a live interface with an IPv4 default route. This view cannot establish end-to-end reachability to a public server. The rate display needs two samples. Bridge entries may include downstream switches and recently disconnected clients.

## Build

Use a new checkout or unpack the upstream source archive into a separate directory. The tested codeload archive for tag v0.7.3 has SHA-256 `6fa5ee062d88adf160b963d0e3e540e2f5524f8b421805490b340af304796159`.

```sh
python3 netui/apply.py /path/to/netui
cd /path/to/netui
npm ci --ignore-scripts --no-audit --no-fund
npm run build
```

The overlay does not install or adopt devices. Its build output consists of local static files. Keep the upstream license files. Back up the existing web directory, stage the hashed assets, then replace the HTML entry point last. Restore the saved entry point to switch back if the previous assets are still present. A NetUI package update may overwrite this custom frontend.

## Browser check

The Topology page uses each bridge's peer MAC to identify the cable at both ends. It ignores downstream addresses learned over that cable, filters old or disconnected bridge entries and gives current station associations priority. If the peer port is unknown, wired placement is withheld for that router. A device seen on two radios during roaming is assigned to the one reporting less inactivity. Counts represent mapped addresses rather than distinct people.

Each router has shortcuts for Ethernet and its radios. The topology tests cover cable discovery, stale addresses and roaming. Run them from the patched source directory with `npm test -- src/features/topology`.

Authenticated Chrome checks at 1440 and 390 CSS pixels verified the active WAN route, gateway and AP headings, two sets of LAN port labels and both bands on both devices. Both widths fit without horizontal page overflow. This tested the dashboard on the AP using the monitor-only gateway agent. No additional backend privileges were requested.

If the reserved extender is absent from the bridge, the last monitored port stays visible with an idle line and no inferred clients. A fresh page uses the originally verified main LAN4 as its fallback until a live observation replaces it.
