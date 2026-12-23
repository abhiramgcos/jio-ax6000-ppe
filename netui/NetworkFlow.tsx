import { Link } from 'wouter-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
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
  return <Page title="Topology" subtitle="Internet path and live connections on both routers">
    <div class="nf">
      <div class="nf-flow">
        <div class="nf-hop"><IconGlobe size={24}/><b>Internet</b><small>{!a?'Awaiting WAN':online?rates:'No default route'}</small></div>
        <div class={'nf-wire '+(online?'is-on':'')}><span>WAN</span></div>
        <div class="nf-hop"><IconRouter size={24}/><b>Main Router</b><small>{gateway.ip}</small></div>
        <div class={'nf-wire '+(wired?'is-on':'')}><span>{wired?down.toUpperCase()+' → '+up.toUpperCase():'Checking link'}</span><small>{wired?speed(a?.ports[down]?.speed):''}</small></div>
        <div class="nf-hop"><IconAccessPoint size={24}/><b>Access Point</b><small>{ip(1)}</small></div>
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
