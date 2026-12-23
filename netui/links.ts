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
