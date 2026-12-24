import type { BridgeHost } from '../../api/types';
import { BRIDGE_FRESH_S } from '../../model/clients';

export type NodeLinks = {
  bridge?: string;
  owned: string[];
  active: string[];
  hosts?: BridgeHost[];
  stations: { mac:string; device:string; inactive:number }[];
};
const key=(m:string)=>m.toLowerCase();

// A bridge learns all remote MACs on the transit port. They are not local stations.
export function mapLinks(main:NodeLinks, ap:NodeLinks) {
  const nodes=[main,ap];
  const own=new Set(nodes.flatMap(n=>n.owned).map(key));
  const tables=nodes.map(n=>(n.hosts??[]).filter(h=>!h.wifi && h.bridge==='br-lan' &&
    n.active.includes(h.port) && h.age<=BRIDGE_FRESH_S).sort((a,b)=>a.age-b.age));
  const trunks=tables.map((t,i)=>t.find(h=>key(h.mac)===key(nodes[1-i]?.bridge??''))?.port);
  const entries=new Map<string,{router:number;port:string;age:number;wifi:boolean}>();
  nodes.forEach((node,i)=>node.stations.forEach(s=>{
    const id=key(s.mac), last=entries.get(id);
    if(!own.has(id) && (!last || s.inactive<last.age))
      entries.set(id,{router:i,port:s.device,age:s.inactive,wifi:true});
  }));
  // Without a known peer port, do not guess which clients are behind it.
  tables.forEach((hosts,i)=>hosts.forEach(h=>{
    const id=key(h.mac), last=entries.get(id);
    if(!trunks[i] || h.port===trunks[i] || own.has(id) || last?.wifi || (last && last.age<=h.age)) return;
    entries.set(id,{router:i,port:h.port,age:h.age,wifi:false});
  }));
  return {trunks, entries, at:(router:number,port:string)=>Array.from(entries)
    .filter(([,e])=>e.router===router && e.port===port).map(([id])=>id)};
}

export type Rate={down:number;up:number};
type Counter={rx_bytes:number;tx_bytes:number};
export type Sample={at:number;ports:Record<string,{statistics?:Counter}>};
export function delta(a:Sample|undefined,b:Sample|undefined,key:string,inbound=false):Rate|undefined {
  if(!a || !b) return;
  const secs=(b.at-a.at)/1000;
  const x=a.ports[key]?.statistics,y=b.ports[key]?.statistics;
  if(!x || !y || secs<=0 || secs>8) return;
  const rx=(y.rx_bytes-x.rx_bytes)/secs,tx=(y.tx_bytes-x.tx_bytes)/secs;
  if(!Number.isFinite(rx+tx) || rx<0 || tx<0) return;
  return inbound?{down:rx,up:tx}:{down:tx,up:rx};
}
export function sumRates(list:(Rate|undefined)[]):Rate|undefined {
  const sum={down:0,up:0};
  for(const r of list) {
    if(!r) return;
    sum.down+=r.down;
    sum.up+=r.up;
  }
  return sum;
}

export type WireSample={
  at:number;epoch:number;ports:Record<string,number>;clients:Record<string,[number,number]>;
};
export function clientDelta(a:WireSample|null|undefined,b:WireSample|null|undefined,port:string,id:string,wireless=false):Rate|undefined {
  if(!a || !b || a.epoch!==b.epoch || !(b.ports[port]!>=0) || a.ports[port]!==b.ports[port]) return;
  const key=port+'/'+id;
  const x=a.clients[key], y=b.clients[key];
  if((wireless && (!x || !y)) || (x && !y)) return;
  const elapsed=(b.at-a.at)/1000;
  if(elapsed<=0 || elapsed>8) return;
  const down=((y?.[1]??0)-(x?.[1]??0))/elapsed;
  const up=((y?.[0]??0)-(x?.[0]??0))/elapsed;
  if(!Number.isFinite(down+up) || down<0 || up<0) return;
  return {down,up};
}
export function ranked(ids:string[],get:(id:string)=>Rate|undefined) {
  const total=(r?:Rate)=>r?r.down+r.up:-1;
  return ids.sort((a,b)=>total(get(b))-total(get(a)) || a.localeCompare(b));
}

// The gateway identifies the extender by its DHCP name. Only group other
// learned addresses on its current access port, never on a transit link.
export function extenderPath(map:ReturnType<typeof mapLinks>,names?:Record<string,string>) {
  const found=Array.from(map.entries).filter(([id,e])=>
    !e.wifi && names?.[id]?.toLowerCase()==='tplinkextender');
  if(found.length!==1) return;
  const [id,{router,port}]=found[0]!;
  return {id,router,port,clients:map.at(router,port).filter(mac=>mac!==id)};
}
