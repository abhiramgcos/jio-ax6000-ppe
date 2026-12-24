import {it, expect} from 'vitest';
import {mapLinks, type NodeLinks} from './links';
const row=(port:string,mac:string,age=2)=>({bridge:'br-lan',port,mac,age});
function node(bridge:string):NodeLinks {
  return {bridge,owned:[bridge],active:['lan1','lan2','lan3'],stations:[],hosts:[]};
}
it('resolves the actual cable in both directions and drops transit copies',()=>{
  const a=node('main'), b=node('ap');
  a.hosts=[row('lan3','AP'),row('lan3','pc'),row('lan1','tv'),row('lan4','old')];
  b.hosts=[row('lan1','main'),row('lan1','tv'),row('lan2','pc')];
  const m=mapLinks(a,b);
  expect(m.trunks).toEqual(['lan3','lan1']);
  expect(m.at(0,'lan1')).toEqual(['tv']);
  expect(m.at(1,'lan2')).toEqual(['pc']);
  expect(m.entries.size).toBe(2);
});
it('prefers the most recent radio association over stale records',()=>{
  const a=node('main'), b=node('ap');
  a.hosts=[row('lan2','ap'),row('lan1','phone')];
  a.stations=[{mac:'PHONE',device:'low',inactive:212}];
  b.stations=[{mac:'phone',device:'high',inactive:9}];
  const m=mapLinks(a,b);
  expect(m.at(1,'high')).toEqual(['phone']);
  expect(m.entries.size).toBe(1);
});
it('does not invent a cable or wired clients from stale entries',()=>{
  const a=node('main'), b=node('ap');
  a.hosts=[row('lan3','ap',500),row('lan2','pc')];
  expect(mapLinks(a,b).entries.size).toBe(0);
});

import {delta,sumRates} from './links';
const sample=(at:number,rx_bytes:number,tx_bytes:number)=>({at,ports:{lan1:{statistics:{rx_bytes,tx_bytes}}}});
const start=sample(1000,10,100),end=sample(3500,110,300);
it('uses elapsed time and orients rates toward clients',()=>{
  expect(delta(start,end,'lan1')).toEqual({down:80,up:40});
  expect(delta(start,end,'lan1',true)).toEqual({down:40,up:80});
  expect(delta(start,{...start,at:2000},'lan1')).toEqual({down:0,up:0});
});
it('rejects missing, stale and reset counters',()=>{
  for(const s of [undefined,start,sample(12000,50,600),sample(3000,5,300)])
    expect(delta(start,s,'lan1')).toBeUndefined();
  expect(delta(start,end,'lan2')).toBeUndefined();
});
it('sums local ports only when all samples exist',()=>{
  const rate=delta(start,end,'lan1');
  expect(sumRates([rate,rate])).toEqual({down:160,up:80});
  expect(sumRates([rate,undefined])).toBeUndefined();
});

import {clientDelta,ranked,type WireSample,type Rate} from './links';
const frame=(at:number,clients:WireSample['clients']):WireSample=>({at,epoch:1,ports:{lan1:0},clients});
it('separates clients behind a shared switch and keeps idle clients at zero',()=>{
  const a=frame(1000,{'lan1/a':[500,100]});
  const b=frame(3000,{'lan1/a':[600,500],'lan1/b':[100,0]});
  expect(clientDelta(a,b,'lan1','a')).toEqual({down:200,up:50});
  expect(clientDelta(a,b,'lan1','b')).toEqual({down:0,up:50});
  expect(clientDelta(a,b,'lan1','c')).toEqual({down:0,up:0});
  expect(clientDelta(a,b,'lan1','b',true)).toBeUndefined();
  expect(clientDelta(a,{...b,epoch:2},'lan1','a')).toBeUndefined();
  expect(clientDelta(a,{...b,ports:{lan1:2}},'lan1','a')).toBeUndefined();
});
it('ranks combined upload and download, breaking ties consistently',()=>{
  const rates:Record<string,Rate>={a:{down:1,up:3},b:{down:0,up:9},c:{down:5,up:1},d:{down:1,up:3},e:{down:0,up:0},f:{down:0,up:1}};
  expect(ranked(['e','f','d','c','b','a','g'],id=>rates[id]).slice(0,5)).toEqual(['b','c','a','d','f']);
});

import {extenderPath} from './links';
it('groups only peers seen behind the named extender and follows port changes',()=>{
  const a=node('main'),b=node('ap');
  const names={ext:'Tplinkextender'};
  a.hosts=[row('lan3','ap'),row('lan1','ext'),row('lan1','phone'),row('lan2','tv')];
  b.hosts=[row('lan1','main'),row('lan1','ext')];
  expect(extenderPath(mapLinks(a,b),names)).toEqual({id:'ext',router:0,port:'lan1',clients:['phone']});
  b.stations=[{device:'radio',mac:'phone',inactive:1}];
  expect(extenderPath(mapLinks(a,b),names)?.clients).toEqual([]);
  a.hosts=[row('lan3','ap'),row('lan3','ext')];
  expect(extenderPath(mapLinks(a,b),names)).toBeUndefined();
  b.hosts=[row('lan1','main'),row('lan2','ext')];
  expect(extenderPath(mapLinks(a,b),names)?.router).toBe(1);
  expect(extenderPath(mapLinks(a,b))).toBeUndefined();
});
