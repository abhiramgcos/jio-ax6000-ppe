import { Link } from 'wouter-preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ManagedDevice } from '../../api/types';
import { useClients } from '../../model/hooks';
import { displayName } from '../../model/clients';
import { IconAccessPoint, IconEthernet, IconGlobe, IconRouter, IconWifi, SignalBars } from '../../components/icons';
import { Page, Dot } from '../../components/ui';
import { formatDuration, formatBytes, compactRate } from '../../lib/format';
import { connected, uplink, useNode, type Snapshot } from '../dashboard/GatewayOverview';
import { mapLinks } from './links';
import './NetworkFlow.css';

const isPort=(name:string)=>/^(wan|lan\d+)$/.test(name);
const bandName=(device:string,freq?:number)=>!freq?device:freq<3000?'2.4 GHz':freq<5925?'5 GHz':'6 GHz';
const speed=(s?:string)=>{
  const n=parseInt(s??'');
  return n>=1000?n/1000+' Gbps':n>0?n+' Mbps':'Link up';
};
function inputs(s?:Snapshot) {
  const ports=s?.ports??{};
  return {
    bridge:ports['br-lan']?.macaddr,
    owned:Object.values(ports).flatMap(p=>p.macaddr?[p.macaddr]:[]),
    active:Object.keys(ports).filter(p=>isPort(p) && ports[p]?.carrier),
    hosts:s?.hosts,
    stations:s?.radios.flatMap(r=>(r.stations??[]).map(c=>({...c,device:r.device})))??[]
  };
}
const traffic=(s?:Snapshot)=>s?.ports[uplink(s)?.l3_device||'wan']?.statistics;
function useRates(s?:Snapshot) {
  const prev=useRef<Snapshot>();
  const [rates,set]=useState('Measuring traffic…');
  useEffect(()=>{
    const old=prev.current,a=traffic(old),b=traffic(s);
    if(s && old && a && b && s.at>old.at && s.at-old.at<45000 && b.rx_bytes>=a.rx_bytes && b.tx_bytes>=a.tx_bytes){
      const scale=1000/(s.at-old.at);
      set('↓ '+compactRate((b.rx_bytes-a.rx_bytes)*scale)+'  ↑ '+compactRate((b.tx_bytes-a.tx_bytes)*scale));
    } else set('Measuring traffic…');
    prev.current=s;
  },[s]);
  return rates;
}
type Wire = {id:string; d:string; moving:boolean; radio:boolean};
function FlowLines({layout}:{layout:string}) {
  const ref=useRef<SVGSVGElement>(null);
  const [paths,setPaths]=useState<Wire[]>([]);
  useLayoutEffect(()=>{
    const svg=ref.current,box=svg?.parentElement;
    if(!box || !svg) return;
    const nodes=Array.from(box.querySelectorAll<HTMLElement>('[data-hop]'));
    const draw=()=>{
      const origin=svg.getBoundingClientRect();
      const result:Wire[]=[];
      for(const node of nodes) {
        const parent=nodes.find(el=>el.dataset.hop===node.dataset.from);
        if(!parent) continue;
        const p=parent.getBoundingClientRect(), t=node.getBoundingClientRect();
        const x=p.left+p.width/2-origin.left, y=p.bottom-origin.top;
        const u=t.left+t.width/2-origin.left, v=t.top-origin.top;
        let d:string;
        if(node.dataset.branch && getComputedStyle(node.parentElement!).flexDirection==='column') {
          const start=p.right-origin.left,end=t.left-origin.left,mid=(start+end)/2;
          const py=p.top+p.height/2-origin.top,ty=v+t.height/2;
          d='M'+start+','+py+' C'+mid+','+py+' '+mid+','+ty+' '+end+','+ty;
        } else if(node.dataset.branch) {
          const mid=(v+y)/2;
          d='M'+x+','+y+' C'+x+','+mid+' '+u+','+mid+' '+u+','+v;
        } else if(t.left>p.right) {
          d='M'+(p.right-origin.left)+','+(p.top+p.height/2-origin.top)+' H'+(t.left-origin.left);
        } else {
          d='M'+x+','+y+' V'+v;
        }
        result.push({id:node.dataset.hop!,d,moving:node.dataset.active==='yes',radio:node.dataset.branch==='radio'});
      }
      setPaths(result);
    };
    draw();
    const resize=new ResizeObserver(draw);
    resize.observe(box);
    nodes.forEach(el=>resize.observe(el));
    return ()=>resize.disconnect();
  },[layout]);
  return <svg ref={ref} class="nf-lines" fill="none" stroke-width="2" aria-hidden="true">
    {paths.map(w=><g key={w.id} data-wire={w.id}>
      <path d={w.d} stroke="var(--line-strong)" stroke-dasharray={w.moving?undefined:'4 5'}/>
      {w.moving && <path d={w.d} class="flow" stroke={w.radio?'var(--live)':'var(--accent)'}/>}
    </g>)}
  </svg>;
}
export function NetworkFlow({gateway}:{gateway:ManagedDevice}) {
  const main=useNode(gateway.mac), local=useNode();
  const {clients}=useClients();
  const people=new Map(clients.map(c=>[c.mac.toLowerCase(),c]));
  const a=main.isError?undefined:main.data, b=local.isError?undefined:local.data;
  const links=mapLinks(inputs(a),inputs(b));
  const [down,up]=links.trunks;
  const rates=useRates(a);
  const online=connected(a);
  const wired=down && up;
  const totals=Array.from(links.entries.values());
  const wireless=totals.filter(e=>e.wifi).length;
  const ports=(s:Snapshot,i:number)=>Object.entries(s.ports).filter(([p])=>isPort(p) && (i===1||p!=='wan')).sort(([p],[q])=>p.localeCompare(q));
  const name=(i:number)=>i===0?'Main Router':'Access Point';
  const ip=(i:number)=>i===0?gateway.ip:window.location.hostname;
  function chip(id:string,device:string,s:Snapshot) {
    const c=people.get(id);
    const sta=s.radios.find(r=>r.device===device)?.stations?.find(x=>x.mac.toLowerCase()===id);
    const info=c?displayName(c):id;
    const card=<>
      {sta?<SignalBars dbm={sta.signal}/>:<IconEthernet size={14}/>}
      <span class="min-w-0 flex-1"><strong class="block truncate font-medium">{info}</strong>
        <small class="block truncate">{c?.ip ?? (info!==id?id:'MAC address')}{sta?' · '+(sta.tx.rate/1000).toFixed(1)+' Mbps':''}</small>
      </span>
      {sta && <small>{sta.signal} dBm</small>}
    </>;
    return <li data-client={id} key={id}>{c?<Link href={'/clients/'+id} class="nf-chip" title={id}>{card}</Link>:<div class="nf-chip">{card}</div>}</li>;
  }
  function unit(s:Snapshot|undefined,i:number) {
    const trunk=links.trunks[i];
    const count=totals.filter(e=>e.router===i).length;
    const Icon=i===0?IconRouter:IconAccessPoint;
    return <section key={i} data-unit={i} class="nf-unit">
      <header class="nf-head">
        <span class="nf-icon"><Icon size={23}/></span>
        <div class="min-w-0 flex-1"><h2>{name(i)}</h2><small>{ip(i)} · {s?formatDuration(s.sys.uptime)+' uptime':'Waiting for data'}</small></div>
        <a href={'https://'+ip(i)+'/cgi-bin/luci/'} class="text-accent hover:underline">LuCI ↗</a>
      </header>
      {!s ? <div class="p-4">{(i?local:main).isError?'Unable to read router status. Retrying…':'Loading live connections…'}</div> :
      <>
      <div class="nf-jump">
        <button type="button" onClick={()=>document.getElementById('wired-'+i)?.scrollIntoView({block:'center'})}>
          Ethernet <b>{trunk?totals.filter(e=>e.router===i&&!e.wifi).length:'—'}</b>
        </button>
        {s.radios.map(r=><button type="button" key={r.device} onClick={()=>document.getElementById(i+'-'+r.device)?.scrollIntoView({block:'center'})}>
          {bandName(r.device,r.info?.frequency)} <b>{r.stations?links.at(i,r.device).length:'—'}</b>
        </button>)}
      </div>
      <div class="nf-tree">
        <div class="nf-branch" id={'wired-'+i}>
          <div class="nf-section"><IconEthernet size={17}/><h3>Ethernet</h3><small>{ports(s,i).filter(([,v])=>v.carrier).length} links up</small></div>
          {i===0 && <div class="nf-port nf-route"><b>WAN</b><span>Internet</span><small>{s.ports.wan?.carrier?speed(s.ports.wan.speed):'No link'}</small></div>}
          {ports(s,i).map(([p,v])=>{
            const ids=links.at(i,p);
            const isTrunk=p===trunk;
            return <div key={p} data-port={p}>
              <div class={'nf-port '+(isTrunk?'nf-route':'')} title={v.statistics?'RX '+formatBytes(v.statistics.rx_bytes)+' · TX '+formatBytes(v.statistics.tx_bytes):''}>
                <b class="flex items-center gap-1.5"><Dot tone={v.carrier?'ok':'neutral'}/>{p.toUpperCase()}</b>
                <span>{isTrunk?name(1-i)+(links.trunks[1-i]?' · '+links.trunks[1-i]?.toUpperCase():''):!v.carrier?'Disconnected':!trunk?'Path unknown':ids.length?ids.length+(ids.length===1?' device':' devices'):'No recent address'}</span>
                <small>{v.carrier?speed(v.speed):'—'}</small>
              </div>
              {!!ids.length && <ul class="nf-leaves">{ids.map(id=>chip(id,p,s))}</ul>}
            </div>;
          })}
        </div>
        {s.radios.length===0 && <div class="nf-branch">Wi-Fi data unavailable</div>}
        {s.radios.map(({device,info,stations})=>{
          const ids=links.at(i,device);
          const band=bandName(device, info?.frequency);
          return <div class="nf-branch" id={i+'-'+device} data-band={band} key={device}>
            <div class="nf-section"><IconWifi size={17}/><h3>{band}</h3><small>{stations?ids.length+' connected':'Unavailable'}</small></div>
            {info && <div class="mb-2 truncate text-xs text-muted">{info.ssid} · Channel {info.channel} · {info.htmode} · {info.txpower} dBm</div>}
            {ids.length?<ul class="nf-leaves">{ids.map(id=>chip(id,device,s))}</ul>:<small>{stations?'No connected devices':'Station list unavailable'}</small>}
          </div>;
        })}
      </div></>}
      {s && <footer>{count} mapped · Updated {new Date(s.at).toLocaleTimeString()}</footer>}
    </section>;
  }
  function rack(s:Snapshot|undefined,i:number) {
    const Icon=i===0?IconRouter:IconAccessPoint;
    const parent=i?'ap':'main';
    const branches=[
      {id:'wired-'+i,title:'Ethernet',count:links.trunks[i]?totals.filter(e=>e.router===i&&!e.wifi).length:null},
      ...(s?.radios??[]).map(r=>({id:i+'-'+r.device,title:bandName(r.device,r.info?.frequency),count:r.stations?links.at(i,r.device).length:null}))
    ];
    return <div class="nf-rack">
      <div class="nf-hop" data-hop={parent} data-from={i?'main':'internet'} data-active={(i?wired:online)?'yes':'no'}>
        <span class="nf-icon"><Icon size={23}/></span>
        <div><b>{name(i)}</b><small>{ip(i)}</small></div>
      </div>
      <div class="nf-fan">{branches.map((branch,k)=>
        <button type="button" key={branch.id} data-hop={branch.id} data-from={parent}
          data-branch={k?'radio':'cable'} data-active={branch.count?'yes':'no'}
          onClick={()=>document.getElementById(branch.id)?.scrollIntoView({block:'center'})}>
          {k?<IconWifi size={16}/>:<IconEthernet size={16}/>}
          <span>{branch.title}</span><b>{branch.count??'—'}</b>
        </button>)}</div>
    </div>;
  }
  return <Page title="Topology" subtitle="Internet path and live connections on both routers">
    <div class="nf">
      <div class="nf-flow">
        <FlowLines layout={JSON.stringify([online,wired,Array.from(links.entries.values(),e=>[e.router,e.port]),a?.radios.map(r=>r.device),b?.radios.map(r=>r.device)])}/>
        <div class="nf-source">
          <div class="nf-hop" data-hop="internet"><span class="nf-icon"><IconGlobe size={23}/></span><div><b>Internet</b><small>{!a?'Awaiting WAN':online?'WAN connected':'No default route'}</small></div></div>
          <span class="nf-rates">{online?rates:'—'}</span>
        </div>
        {rack(a,0)}
        <div class="nf-cable"><span>{wired?down.toUpperCase()+' → '+up.toUpperCase():'Checking link'}</span><small>{wired?speed(a?.ports[down]?.speed):''}</small></div>
        {rack(b,1)}
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>{totals.length} devices mapped · {totals.length-wireless} wired · {wireless} wireless</span>
        <span>Refreshes every 10 seconds</span>
      </div>
      <div class="nf-units">{unit(a,0)}{unit(b,1)}</div>
      <small>Wired devices are mapped by recently learned addresses. Devices behind a switch share its port. Wi-Fi rates show the transmit link speed.</small>
    </div>
  </Page>;
}
