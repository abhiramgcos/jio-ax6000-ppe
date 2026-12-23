"""Apply to a local checkout of msjonker/netui v0.7.3 before npm run build."""
import json
import pathlib
import shutil
import sys

root = pathlib.Path(sys.argv[1])
if json.loads((root / "package.json").read_text(encoding="utf8"))["version"] != "0.7.3":
    raise SystemExit("Expected NetUI 0.7.3")
src = root / "src"
dash = src / "features/dashboard"
shutil.copyfile(pathlib.Path(__file__).with_name("GatewayOverview.tsx"), dash / "GatewayOverview.tsx")
topology = src / "features/topology"
for name in ("NetworkFlow.tsx", "NetworkFlow.css", "links.ts", "links.test.ts"):
    shutil.copyfile(pathlib.Path(__file__).with_name(name), topology / name)
for path, marker, entry, imports in [
    (topology / "TopologyPage.tsx", "export function TopologyPage() {",
     "  const gateway = useGateway();\n  return gateway ? <NetworkFlow gateway={gateway} /> : <LocalTopology />;\n}\n\nfunction LocalTopology() {",
     "import { useGateway } from '../dashboard/GatewayOverview';\nimport { NetworkFlow } from './NetworkFlow';"),
    (dash / "DashboardPage.tsx", "export function DashboardPage() {",
     "  const gateway = useGateway();\n  return gateway ? <GatewayOverview gateway={gateway} /> : <LocalDashboard />;\n}\n\nfunction LocalDashboard() {",
     "import { useGateway, GatewayOverview } from './GatewayOverview';"),
    (src / "app/Shell.tsx", "function InternetStatus() {",
     "  const gateway = useGateway();\n  return gateway ? <GatewayStatus gateway={gateway} /> : <LocalStatus />;\n}\n\nfunction LocalStatus() {",
     "import { useGateway, GatewayStatus } from '../features/dashboard/GatewayOverview';")
]:
    code = path.read_text(encoding="utf8")
    if imports in code:
        continue
    if code.count(marker) != 1:
        raise SystemExit(f"Unexpected structure in {path}")
    path.write_text(imports + "\n" + code.replace(marker, marker + "\n" + entry), encoding="utf8", newline="\n")
