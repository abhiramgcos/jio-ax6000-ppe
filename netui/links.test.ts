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
