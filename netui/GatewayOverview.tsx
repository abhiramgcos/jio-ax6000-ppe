import { useEffect, useRef, useState } from 'preact/hooks';
import { useQuery } from '@tanstack/react-query';
import { read } from '../../api/ubus';
import { relay } from '../../api/devices';
import { useInterfaces, useManagedDevices } from '../../api/queries';
import type { AssocList, BridgeReply, DeviceStatusMap, InterfaceDump, IwinfoInfo, IwinfoDevices, ManagedDevice, SystemBoard, SystemInfo } from '../../api/types';
import { formatBitrate, formatBytes, formatDuration } from '../../lib/format';
import { Card, Dot, Page, Pill } from '../../components/ui';

const panel = 'rounded-xl border border-line bg-surface p-4 min-w-0';
const label = 'text-xs font-medium text-muted';
const dash = '—';
const bytes = (n?:number) => n == null ? dash : formatBytes(n);
const duration = (s?:number) => s == null ? dash : formatDuration(s);
const link = (s?:string) => s && parseInt(s)>0 ? parseInt(s)+' Mbps'+(s.endsWith('F')?' full duplex':'') : dash;

export function useGateway() {
  const interfaces = useInterfaces();
  const devices = useManagedDevices();
  const hop = interfaces.data?.interface.find(i => i.interface === 'lan')?.route?.find(r => r.target === '0.0.0.0' && r.mask === 0)?.nexthop;
  return devices.data?.find(d => d.monitor && !!hop && d.ip === hop);
}

function fetchFrom(mac?: string) {
  return <T,>(obj:string, method:string, args:object={}) =>
    mac ? relay<T>(mac,obj,method,args) : read<T>(obj,method,args);
}

export function useNode(mac?:string) {
  return useQuery({
    queryKey:['gateway-overview',mac || 'local'],
    queryFn:async () => {
      const get = fetchFrom(mac);
      const [net,ports,sys,board,bridge,devices] = await Promise.all([
        get<InterfaceDump>('network.interface','dump'), get<DeviceStatusMap>('network.device','status'),
        get<SystemInfo>('system','info'), get<SystemBoard>('system','board'),
        get<BridgeReply>(mac?'netui.agent':'netui.traffic','bridge').catch(()=>undefined),
        get<IwinfoDevices>('iwinfo','devices').catch(()=>undefined)
      ]);
      const radios = await Promise.all((devices?.devices || []).map(async device => {
        const [info,assoc]=await Promise.all([
          get<IwinfoInfo>('iwinfo','info',{device}).catch(()=>undefined),
          get<AssocList>('iwinfo','assoclist',{device}).catch(()=>undefined)
        ]);
        return {device,info,stations:assoc?.results};
      }));
      return {net,ports,sys,board,hosts:bridge?.hosts,radios,at:Date.now()};
    }, refetchInterval:10000, staleTime:7000, retry:1
  });
}

export type Snapshot = NonNullable<ReturnType<typeof useNode>['data']>;
export function uplink(s?:Snapshot) {
  return s?.net.interface.find(i=>i.interface==='wan') ?? s?.net.interface.find(i=>i.interface!=='lan' && i.route?.some(r=>r.target==='0.0.0.0' && r.mask===0));
}
export function connected(s?:Snapshot) {
  const w=uplink(s);
  return !!(w?.up && w.route?.some(r=>r.target==='0.0.0.0' && r.mask===0));
}
export function GatewayStatus({gateway}:{gateway:ManagedDevice}) {
  const q=useNode(gateway.mac);
  const ok=!q.isError && connected(q.data);
  return <span class="hidden items-center gap-2 text-xs sm:inline-flex"><Dot tone={ok?'ok':'warn'} />{q.isError?'Gateway unavailable':q.isPending?'Checking WAN':ok?'Main WAN up':'Check main WAN'}</span>;
}

function Stat({name,value}:{name:string;value:string}) {
  return <div class="min-w-0"><div class={label}>{name}</div><div class="mt-1 break-words font-semibold tabular-nums">{value}</div></div>;
}
function Internet({gateway}:{gateway:ManagedDevice}) {
  const q=useNode(gateway.mac);
  const now=q.data, wan=uplink(now);
  const nic=now?.ports[wan?.l3_device || wan?.device || 'wan'];
  const old=useRef<Snapshot>();
  const [rate,setRate]=useState([dash,dash]);
  useEffect(()=>{
    if(!now) return;
    const prior=old.current, prev=uplink(prior);
    const a=prior?.ports[prev?.l3_device || prev?.device || 'wan']?.statistics;
    const b=nic?.statistics;
    if(prior && a && b && now.at>prior.at && prev?.l3_device===wan?.l3_device)
      setRate([b.rx_bytes-a.rx_bytes,b.tx_bytes-a.tx_bytes].map(v=>v<0?dash:formatBitrate(v*1000/(now.at-prior.at))));
    old.current=now;
  },[now]);
  const next=wan?.route?.find(r=>r.target==='0.0.0.0' && r.mask===0);
  return <section class="rounded-2xl border border-line bg-accent-soft p-5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-lg font-semibold">Internet via Main Router</h2>
      <Pill>{q.isError?'Gateway unavailable':q.isPending?'Checking':connected(now)?'WAN up · default route active':'WAN route unavailable'}</Pill>
    </div>
    <p class="mt-1 text-sm">Internet → {gateway.ip} · Gateway → {window.location.hostname} · Access point</p>
    {wan && !q.isError && <div class="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
      <Stat name="Download" value={rate[0] ?? dash} /><Stat name="Upload" value={rate[1] ?? dash} />
      <Stat name="WAN link" value={link(nic?.speed)} /><Stat name="WAN uptime" value={duration(wan.uptime)} />
      <Stat name="Protocol" value={wan.proto.toUpperCase()} />
      <Stat name="WAN IPv4" value={wan['ipv4-address']?.[0]?.address || dash} />
      <Stat name="ISP gateway" value={next?.nexthop || dash} /><Stat name="DNS" value={wan['dns-server']?.join(', ') || dash} />
      <Stat name="Received" value={bytes(nic?.statistics?.rx_bytes)} /><Stat name="Sent" value={bytes(nic?.statistics?.tx_bytes)} />
    </div>}
  </section>;
}
function Router({gateway}:{gateway?:ManagedDevice}) {
  const q=useNode(gateway?.mac), s=q.data;
  const ip=gateway?.ip || window.location.hostname;
  const title=gateway?'Main Router':'Access Point';
  if (!s) return <div class={panel}>{title} · {q.isError?'Unable to read status':'Loading…'}</div>;
  const {sys,board,ports,radios,hosts}=s;
  const mem=sys.memory, used=mem.total-(mem.available??mem.free);
  const lan=s.net.interface.find(i=>i.interface==='lan');
  return <section class={panel}>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="flex items-center gap-2 text-lg font-semibold"><Dot tone={q.isError?'warn':'ok'}/>{title} · {ip}</h2>
      <a class="font-medium text-accent hover:underline" href={'https://'+ip+'/cgi-bin/luci/'}>Open LuCI ↗</a>
    </div>
    <p class="mt-1 text-xs text-muted">{board.model} · {board.hostname} · {gateway?'Monitor only':'NetUI host'} · {q.isError?'Stale data from ': 'Updated '}{new Date(s.at).toLocaleTimeString()}</p>
    <div class="my-5 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
      <Stat name="LAN address" value={lan?.['ipv4-address']?.[0]?.address || dash} />
      <Stat name="Uptime" value={duration(sys.uptime)}/>
      <Stat name="Memory used" value={bytes(used)+' / '+bytes(mem.total)} />
      <Stat name="Storage used" value={sys.root?bytes(sys.root.used*1024)+' / '+bytes(sys.root.total*1024):dash} />
      <Stat name="Load · 1 / 5 / 15 min" value={sys.load.map(x=>(x/65536).toFixed(2)).join(' / ')} />
      <Stat name="Kernel" value={board.kernel} />
    </div>
    <p class="mb-4 text-xs text-muted">{board.release.description} · {board.system}</p>
    <h3 class="mb-2 font-semibold">Ethernet ports</h3>
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
      {Object.entries(ports).filter(([p])=>/^(wan|lan\d+)$/.test(p)).sort(([a],[b])=>a.startsWith('w')?-1:b.startsWith('w')?1:a.localeCompare(b)).map(([p,v])=>{
        const learned=hosts?.filter(h=>h.port===p);
        return <div key={p} class="rounded-xl border border-line bg-subtle p-3 text-xs">
          <div class="mb-1 flex items-center gap-2 font-semibold"><Dot tone={v.carrier?'ok':'neutral'} />{p.toUpperCase()}{!gateway&&p==='wan'?' · LAN bridge':''}</div>
          <div>{v.carrier?link(v.speed):'Disconnected'}</div>
          <div class="mt-2 text-muted">RX {bytes(v.statistics?.rx_bytes)}<br/>TX {bytes(v.statistics?.tx_bytes)}</div>
          <details class="mt-2"><summary class="cursor-pointer text-accent">Details</summary>
            <div class="mt-2 break-all">{v.macaddr}<br/>MTU {v.mtu}<br/>RX / TX errors {v.statistics?.rx_errors} / {v.statistics?.tx_errors}<br/>Drops {v.statistics?.rx_dropped} / {v.statistics?.tx_dropped}</div>
            {!!learned?.length && <div class="mt-2">Learned addresses{learned.map(h=><div class="break-all font-mono" key={h.mac}>{h.mac}</div>)}</div>}
          </details>
        </div>;
      })}
    </div>
    <div class="mt-4 grid gap-3 lg:grid-cols-2">
      {!radios.length && <div>Radio data unavailable</div>}
      {radios.map(({device,info,stations})=>{
        const band=info?.frequency ? info.frequency<3000?'2.4 GHz':info.frequency<5925?'5 GHz':'6 GHz':device;
        const enc=info?.encryption as {enabled:boolean;wpa?:number[];ciphers?:string[]}|undefined;
        return <div key={device} class={panel}>
          <div class="flex flex-wrap items-center justify-between gap-2"><h3 class="font-semibold">{band} · {info?.ssid || dash}</h3><Pill>{stations?.length??dash} connected</Pill></div>
          <p class="my-2 text-xs">Channel {info?.channel??dash} · {info?.htmode} · {info?.txpower??dash} dBm · {info?.country} · Noise {info?.noise??dash} dBm</p>
          <div class={label}>BSSID {info?.bssid} · {enc?.wpa?.map(x=>'WPA'+x).join('/')} {enc?.ciphers?.join(', ').toUpperCase()}</div>
          <div class="mt-2 text-xs">RX {bytes(ports[device]?.statistics?.rx_bytes)} · TX {bytes(ports[device]?.statistics?.tx_bytes)}</div>
          {stations?.map(c=><div class="mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-line pt-2 text-xs" key={c.mac}>
            <span class="font-mono">{c.mac}</span><span>{c.signal} dBm</span><span>RX / TX {c.rx.rate/1000} / {c.tx.rate/1000} Mbps</span>
          </div>)}
        </div>;
      })}
    </div>
  </section>;
}
export function GatewayOverview({gateway}:{gateway:ManagedDevice}) {
  return <Page title="Dashboard"><div class="grid min-w-0 grid-cols-1 gap-4">
    <Internet gateway={gateway}/><Router gateway={gateway}/><Router/>
    <Card title="Management"><p>NetUI settings apply to the access point. Use the Main Router LuCI link for gateway settings. WAN activity is sampled every 10 seconds.</p></Card>
  </div></Page>;
}
