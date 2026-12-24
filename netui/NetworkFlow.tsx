import { Link } from 'wouter-preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ManagedDevice } from '../../api/types';
import { useClients } from '../../model/hooks';
import { displayName } from '../../model/clients';
import { IconAccessPoint, IconEthernet, IconGlobe, IconRouter, IconWifi, SignalBars } from '../../components/icons';
import { Page, Dot } from '../../components/ui';
import { formatDuration, formatBytes } from '../../lib/format';
import { connected, uplink, useNode, type Snapshot } from '../dashboard/GatewayOverview';
import { useQuery } from '@tanstack/react-query';
import { read } from '../../api/ubus';
import { relay } from '../../api/devices';
import type { AssocList,DeviceStatusMap } from '../../api/types';
import { extenderPath, clientDelta, ranked, type WireSample, mapLinks, delta, sumRates, type Rate, type Sample } from './links';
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
function useRates(mac?:string) {
  const q=useQuery({
    queryKey:['flow-counters',mac||'local'],
    queryFn:async()=>{
      const ports=await (mac?relay<DeviceStatusMap>(mac,'network.device','status',{}):read<DeviceStatusMap>('network.device','status',{}));
      return {ports,at:performance.now()};
    },refetchInterval:2000,retry:false,staleTime:4500
  });
  const prev=useRef<Sample>();
  const [pair,set]=useState<[Sample|undefined,Sample]|undefined>();
  useEffect(()=>{
    if(!q.data || q.isError) {prev.current=undefined;set(undefined);return;}
    set([prev.current,q.data]);
    prev.current=q.data;
  },[q.data,q.isError,mac]);
  return (port:string,inbound=false)=>pair && !q.isStale && !q.isError?delta(pair[0],pair[1],port,inbound):undefined;
}
type ClientPoll={wired?:WireSample;names?:Record<string,string>};
function useClientRates(node?:Snapshot,mac?:string) {
  const radios=node?.radios.map(r=>r.device)??[];
  const q=useQuery({
    queryKey:['topology-clients',mac||'local',radios],enabled:!!node,
    queryFn:async()=>{
      const get=<T,>(obj:string,method:string,args:object={})=>mac?relay<T>(mac,obj,method,args):read<T>(obj,method,args);
      const [bridge,lists]=await Promise.all([
        get<ClientPoll>(mac?'netui.agent':'netui.traffic','bridge').catch(()=>undefined),
        Promise.all(radios.map(async port=>({port,list:await get<AssocList>('iwinfo','assoclist',{device:port}).catch(()=>undefined)})))
      ]);
      const wifi:WireSample={at:performance.now(),epoch:0,ports:{},clients:{}};
      const links:Record<string,number>={}, signals:Record<string,number>={};
      for(const {port,list} of lists) {
        if(!list?.results) continue;
        wifi.ports[port]=0;
        for(const sta of list.results) {
          const key=port+'/'+sta.mac.toLowerCase();
          links[key]=sta.tx.rate;
          signals[key]=sta.signal;
          if(sta.rx.bytes!=null && sta.tx.bytes!=null) wifi.clients[key]=[sta.rx.bytes,sta.tx.bytes];
        }
      }
      return {wifi,links,signals,wired:bridge?.wired,names:bridge?.names};
    },refetchInterval:2000,retry:false,staleTime:4500
  });
  const prev=useRef<typeof q.data>();
  const [pair,set]=useState<[typeof q.data,typeof q.data]>();
  useEffect(()=>{
    set([prev.current,q.data]);
    prev.current=q.data;
  },[q.data]);
  return {names:q.data?.names,links:q.data?.links,signals:q.isStale?undefined:q.data?.signals,rate:(port:string,id:string,wifi:boolean)=>{
    const k=wifi?'wifi':'wired';
    if(!node || !pair || q.isError || q.isStale) return;
    return clientDelta(pair[0]?.[k],pair[1]?.[k],port,id,wifi);
  }};
}
function rateText(n?:number) {
  if(n==null) return '—';
  const bits=n*8;
  if(bits<1000) return Math.round(bits)+' bps';
  const [v,u]=bits>=1e9?[bits/1e9,'Gbps']:bits>=1e6?[bits/1e6,'Mbps']:[bits/1e3,'kbps'];
  return Number(v.toFixed(v<100?1:0))+' '+u;
}
function Rates({rate}:{rate?:Rate}) {
  return <span class="nf-pair" data-sampled={rate?'yes':'no'}>
    <span title="Download">↓ {rateText(rate?.down)}</span>
    <span title="Upload">↑ {rateText(rate?.up)}</span>
  </span>;
}
function Streams({d,rate}:{d:string;rate?:Rate}) {
  return <>{(['down','up'] as const).map(dir=>{
    const n=rate?.[dir];
    if(!n) return null;
    const t=Math.min(1,Math.log10(1+n/125)/6);
    return <path key={dir} d={d} data-dir={dir} class="flow"
      stroke={dir==='down'?'var(--accent)':'var(--live)'}
      transform={dir==='down'?'translate(-2 -2)':'translate(2 2)'}
      style={{animationDuration:(2-1.78*t)+'s',animationDirection:dir==='down'?'normal':'reverse',strokeWidth:1.8+2*t}}/>;
  })}</>;
}
function Meter({rate}:{rate?:Rate}) {
  return <div class="nf-meter"><Rates rate={rate}/><svg aria-hidden="true" viewBox="0 0 100 12" preserveAspectRatio="none">
    <path d="M0 6H100" stroke="var(--line)"/><Streams d="M0 6H100" rate={rate}/>
  </svg></div>;
}
type Wire = {id:string;d:string};
function FlowLines({layout,rates}:{layout:string;rates:Record<string,Rate|undefined>}) {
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
        if(node.dataset.hop==='extender' && t.left>p.right) {
          const jack=parent.querySelector('[data-ext-port=yes]')?.getBoundingClientRect()??p;
          const start=p.right-origin.left,end=t.left-origin.left,mid=(start+end)/2;
          const py=jack.top+jack.height/2-origin.top,ty=v+t.height/2;
          d='M'+start+','+py+' C'+mid+','+py+' '+mid+','+ty+' '+end+','+ty;
        } else if(node.dataset.branch && getComputedStyle(node.closest('.nf-fan')!).flexDirection==='column') {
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
        result.push({id:node.dataset.hop!,d});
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
      <path d={w.d} stroke="var(--line-strong)" stroke-dasharray={rates[w.id]?.down || rates[w.id]?.up?undefined:'4 5'}/>
      <Streams d={w.d} rate={rates[w.id]}/>
    </g>)}
  </svg>;
}
export function NetworkFlow({gateway}:{gateway:ManagedDevice}) {
  const main=useNode(gateway.mac), local=useNode();
  const {clients}=useClients();
  const people=new Map(clients.map(c=>[c.mac.toLowerCase(),c]));
  const a=main.isError?undefined:main.data, b=local.isError?undefined:local.data;
  const live=[useClientRates(a,gateway.mac),useClientRates(b)] as const;
  const links=mapLinks(inputs(a),inputs(b));
  const extender=extenderPath(links,live[0].names);
  const lastPort=useRef({router:0,port:'lan4'});
  useEffect(()=>{
    if(extender) lastPort.current={router:extender.router,port:extender.port};
  },[extender?.router,extender?.port]);
  const known=Object.values(live[0].names??{}).some(n=>n.toLowerCase()==='tplinkextender');
  const [down,up]=links.trunks;
  const counters=[useRates(gateway.mac),useRates()];
  const wan=counters[0]!(a && uplink(a)?.l3_device || 'wan',true);
  const portRate=(i:number,p:string)=>counters[i]!(p,i===1 && p===up);
  const online=connected(a);
  const wired=down && up;
  const totals=Array.from(links.entries).filter(([id])=>id!==extender?.id).map(([,e])=>e);
  const wireless=totals.filter(e=>e.wifi).length;
  const ports=(s:Snapshot,i:number)=>Object.entries(s.ports).filter(([p])=>isPort(p) && (i===1||p!=='wan')).sort(([p],[q])=>p.localeCompare(q));
  const rates:Record<string,Rate|undefined>={main:online?wan:undefined,ap:wired?portRate(1,up):undefined};
  [a,b].forEach((s,i)=>{
    if(!s) return;
    const trunk=links.trunks[i];
    if(trunk) rates['wired-'+i]=sumRates(ports(s,i).filter(([p,v])=>p!==trunk && v.carrier).map(([p])=>portRate(i,p)));
    for(const r of s.radios) rates[i+'-'+r.device]=portRate(i,r.device);
  });
  if(extender) rates.extender=portRate(extender.router,extender.port);
  const name=(i:number)=>i===0?'Main Router':'Access Point';
  const ip=(i:number)=>i===0?gateway.ip:window.location.hostname;
  function detail(id:string) {
    const e=links.entries.get(id)!;
    const node=e.router?b:a, feed=live[e.router]!;
    const c=people.get(id);
    const label=live[0].names?.[id] || live[1].names?.[id] || (c?displayName(c):id);
    const rate=feed.rate(e.port,id,e.wifi);
    const tx=feed.links?.[e.port+'/'+id] ?? node?.radios.find(r=>r.device===e.port)?.stations?.find(x=>x.mac.toLowerCase()===id)?.tx.rate;
    const line=node?.ports[e.port]?.speed;
    const link=e.wifi?'Link '+(tx?Number((tx/1000).toFixed(1))+' Mbps':'—'):e.port.toUpperCase()+' · '+(line?speed(line):'—');
    const signal=e.wifi?feed.signals?.[e.port+'/'+id]:undefined;
    return {label,rate,link,signal};
  }
  const order=(ids:string[])=>ranked(ids,id=>detail(id).rate);
  function chip(id:string,device:string,s:Snapshot) {
    const c=people.get(id);
    const sta=s.radios.find(r=>r.device===device)?.stations?.find(x=>x.mac.toLowerCase()===id);
    const {label:info,rate,link,signal}=detail(id);
    const card=<>
      {sta?<SignalBars dbm={signal??sta.signal}/>:<IconEthernet size={14}/>}
      <span class="min-w-0 flex-1"><strong class="block truncate font-medium">{info}</strong>
        <small class="block truncate">{c?.ip ?? (info!==id?id:'MAC address')}</small>
        <small class="block">{link}</small>
        <Rates rate={rate}/>
      </span>
      {sta && <small>{signal??sta.signal} dBm</small>}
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
            const via=extender?.router===i && extender.port===p;
            const ids=order(links.at(i,p).filter(id=>id!==extender?.id));
            const isTrunk=p===trunk;
            return <div key={p} data-port={p} id={i+'-port-'+p}>
              <div class={'nf-port '+(isTrunk?'nf-route':'')} title={v.statistics?'RX '+formatBytes(v.statistics.rx_bytes)+' · TX '+formatBytes(v.statistics.tx_bytes):''}>
                <b class="flex items-center gap-1.5"><Dot tone={v.carrier?'ok':'neutral'}/>{p.toUpperCase()}</b>
                <span>{isTrunk?name(1-i)+(links.trunks[1-i]?' · '+links.trunks[1-i]?.toUpperCase():''):via?'TP-Link extender':!v.carrier?'Disconnected':!trunk?'Path unknown':ids.length?ids.length+(ids.length===1?' device':' devices'):'No recent address'}</span>
                <small>{v.carrier?speed(v.speed):'—'}</small>
              </div>
              <Meter rate={portRate(i,p)}/>
              {via && <small>Devices inferred from the shared port · Individual link speeds unavailable</small>}
              {!!ids.length && <ul class="nf-leaves">{ids.map(id=>chip(id,p,s))}</ul>}
            </div>;
          })}
        </div>
        {s.radios.length===0 && <div class="nf-branch">Wi-Fi data unavailable</div>}
        {s.radios.map(({device,info,stations})=>{
          const ids=order(links.at(i,device));
          const band=bandName(device, info?.frequency);
          return <div class="nf-branch" id={i+'-'+device} data-band={band} key={device}>
            <div class="nf-section"><IconWifi size={17}/><h3>{band}</h3><small>{stations?ids.length+' connected':'Unavailable'}</small></div>
            <Meter rate={rates[i+'-'+device]}/>
            {info && <div class="mb-2 truncate text-xs text-muted">{info.ssid} · Channel {info.channel} · {info.htmode} · {info.txpower} dBm</div>}
            {ids.length?<ul class="nf-leaves">{ids.map(id=>chip(id,device,s))}</ul>:<small>{stations?'No connected devices':'Station list unavailable'}</small>}
          </div>;
        })}
      </div></>}
      {s && <footer>{count} mapped · Updated {new Date(s.at).toLocaleTimeString()}</footer>}
    </section>;
  }
  function preview(ids:string[]) {
    return <span class="nf-preview">{order(ids).slice(0,5).map(id=>{
      const {label,rate,link,signal}=detail(id);
      return <span class="nf-person" key={id} title={label} data-volume={rate?rate.down+rate.up:-1}>
        <strong>{label}</strong><small>{link}</small>
        {signal!=null && <span class="nf-signal"><SignalBars dbm={signal}/>{signal} dBm</span>}
        <Rates rate={rate}/>
      </span>;
    })}{ids.length>5 && <em>+{ids.length-5} more</em>}</span>;
  }
  function rack(s:Snapshot|undefined,i:number) {
    const Icon=i===0?IconRouter:IconAccessPoint;
    const parent=i?'ap':'main';
    const ext=extender?.router===i?extender:undefined;
    const anchor=ext?.port??(!extender && known && lastPort.current.router===i?lastPort.current.port:undefined);
    const localIds=Array.from(links.entries).filter(([,e])=>e.router===i && !e.wifi && e.port!==ext?.port).map(([id])=>id);
    const trunk=links.trunks[i];
    const jump=(p:string)=>document.getElementById(i+'-port-'+p)?.scrollIntoView({block:'center'});
    const physical=s?ports(s,i).sort(([p],[q])=>Number(p===anchor)-Number(q===anchor)):[];
    return <div class="nf-rack">
      <div class="nf-hop" data-hop={parent} data-from={i?'main':'internet'} data-active={(i?wired:online)?'yes':'no'}>
        <span class="nf-icon"><Icon size={23}/></span>
        <div><b>{name(i)}</b><small>{ip(i)}</small></div>
      </div>
      <div class="nf-fan">
        <div class="nf-stack">
          <div class="nf-bank" data-hop={'wired-'+i} data-from={parent} data-branch="cable">
            <button type="button" class="nf-local" onClick={()=>document.getElementById('wired-'+i)?.scrollIntoView({block:'center'})}>
              <span class="nf-label"><IconEthernet size={16}/> LAN <b>{trunk?localIds.length:'—'}</b></span>
              <Rates rate={rates['wired-'+i]}/>
              {preview(localIds)}
            </button>
            {physical.map(([p,v])=>{
              const route=p===trunk,via=p===ext?.port;
              const role=!v.carrier?'Disconnected':route?(i?'Uplink':'To AP'):via?'Extender':'Connected';
              const rate=v.carrier?portRate(i,p):undefined;
              return <button key={p} type="button" class="nf-jack" data-jack={p} data-role={role} data-ext-port={p===anchor?'yes':'no'}
                data-active={v.carrier?'yes':'no'} onClick={()=>jump(p)}>
                <span class="nf-label"><Dot tone={v.carrier?'ok':'neutral'}/>{p.toUpperCase()}</span>
                <small>{role}{v.carrier?' · '+speed(v.speed):''}</small>
                {v.carrier && <><Rates rate={rate}/><svg width="100%" height="10" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M0 6H100" stroke="var(--line)"/><Streams d="M0 6H100" rate={rate}/>
                </svg></>}
              </button>;
            })}
          </div>
          {anchor && !ext && <button class="nf-ext nf-offline" type="button" data-hop="extender" data-from={'wired-'+i} onClick={()=>jump(anchor)}>
            <IconAccessPoint size={22}/><strong>TP-Link extender</strong>
            <small>Last seen on {anchor.toUpperCase()}</small>
            <small>{s?.ports[anchor]?.carrier===false?'Link disconnected':'Connection unconfirmed'}</small>
          </button>}
          {ext && <button class="nf-ext" type="button" data-hop="extender" data-from={'wired-'+i} onClick={()=>jump(ext.port)}>
            <IconAccessPoint size={22}/><strong>TP-Link extender</strong>
            <small>{ext.port.toUpperCase()} · {speed(s?.ports[ext.port]?.speed)}</small>
            <Rates rate={rates.extender}/>
            <small>{ext.clients.length} inferred via {ext.port.toUpperCase()}</small>
            {preview(ext.clients)}
          </button>}
        </div>
        {s?.radios.map(r=>{
          const id=i+'-'+r.device, ids=links.at(i,r.device);
          return <button type="button" key={id} data-hop={id} data-from={parent}
            data-branch="radio" data-active={ids.length?'yes':'no'}
            onClick={()=>document.getElementById(id)?.scrollIntoView({block:'center'})}>
            <span class="nf-label"><IconWifi size={16}/>{bandName(r.device,r.info?.frequency)} <b>{r.stations?ids.length:'—'}</b></span>
            <Rates rate={rates[id]}/>{preview(ids)}
          </button>;
        })}
      </div>
    </div>;
  }
  return <Page title="Topology" subtitle="Internet path and live connections on both routers">
    <div class="nf">
      <div class="nf-flow">
        <FlowLines rates={rates} layout={JSON.stringify([online,wired,known,extender?.router,extender?.port,Array.from(links.entries.values(),e=>[e.router,e.port]),a?.radios.map(r=>r.device),b?.radios.map(r=>r.device)])}/>
        <div class="nf-source">
          <div class="nf-hop" data-hop="internet"><span class="nf-icon"><IconGlobe size={23}/></span><div><b>Internet</b><small>{!a?'Awaiting WAN':online?'WAN connected':'No default route'}</small></div></div>
          <span class="nf-rates"><Rates rate={rates.main}/><span class="nf-key">↓ Download · ↑ Upload</span></span>
        </div>
        {rack(a,0)}
        <div class="nf-cable"><span>{wired?down.toUpperCase()+' → '+up.toUpperCase():'Checking link'}</span><small>{wired?speed(a?.ports[down]?.speed):''}<Rates rate={rates.ap}/></small></div>
        {rack(b,1)}
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>{totals.length} devices mapped · {totals.length-wireless-(extender?.clients.length??0)} LAN · {wireless} Wi-Fi{extender?' · '+extender.clients.length+' via extender (inferred)':''}</span>
        <span>Traffic every 2 seconds · Devices every 10 seconds</span>
      </div>
      <div class="nf-units">{unit(a,0)}{unit(b,1)}</div>
      <small>Wired devices are mapped by recently learned addresses. Devices behind a switch share its port. LAN rates include the extender and exclude the cable between routers. LAN counts exclude the extender branch. Devices on the extender port are grouped by their shared path. Their Wi-Fi band and signal are unknown. Arrows show measured traffic toward and from clients, including local transfers and broadcasts. Top five per group by combined download and upload. Wi-Fi link speed is the current transmit rate. Wired link speed is the router port speed, shared by devices behind a switch. A dash means no reliable sample yet.</small>
    </div>
  </Page>;
}
