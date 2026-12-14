// CPU regression: A380 exterior lighting set from the ATA 33 training manual (real GLBs).
// Run: node tests/a380-lights.mjs (no browser, GPU, external network or deployment).
import './webp-image-stub.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {A380Aircraft} from '../src/a380-aircraft.js';

globalThis.self??=globalThis;
globalThis.createImageBitmap??=async()=>({width:1,height:1,close(){}});
globalThis.ProgressEvent??=class ProgressEvent{constructor(type,props){this.type=type;Object.assign(this,props);}};
const fetchImpl=async url=>{
 const data=await readFile(new URL('../assets/a380/'+url.split('/').pop(),import.meta.url));
 return {ok:true,arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)};
};
const craft=await new A380Aircraft({fetchImpl}).load();craft.root.updateMatrixWorld(true);

const kinds=craft.lights.map(m=>m.userData.lightKind);
const count=k=>kinds.filter(x=>x===k).length;
// Navigation: left red, right green, tail white. Anti-collision beacons: two upper + one lower (red).
// Strobes: each wingtip leading edge plus one under the tail cone (white).
assert.equal(count('nav'),3,'navigation lights: red wingtip, green wingtip, white tail');
assert.equal(count('beacon'),3,'anti-collision beacons: two upper and one lower');
assert.equal(count('strobe'),3,'anti-collision strobes: wingtips and tail cone');

const byColor=k=>craft.lights.filter(m=>m.userData.lightKind===k).map(m=>m.material.color.getHex());
assert.deepEqual(byColor('nav').sort(),[0x33ff99,0xff3333,0xffffff].sort(),'nav colours: red, green, white');
assert.deepEqual([...new Set(byColor('beacon'))],[0xff4422],'beacons are red');
assert.deepEqual([...new Set(byColor('strobe'))],[0xffffff],'strobes are white');

// Placement: wingtip lights on the wing tips, tail nav and tail strobe at the aft cone, beacons on the fuselage.
const wingL=craft.wingtipPoints[0],wingR=craft.wingtipPoints[1];
const navAt=(c)=>craft.lights.find(m=>m.userData.lightKind==='nav'&&m.material.color.getHex()===c).position;
assert(navAt(0xff3333).distanceTo(wingL)<1e-6,'left red nav at left wingtip');
assert(navAt(0x33ff99).distanceTo(wingR)<1e-6,'right green nav at right wingtip');
const tail=craft.lights.find(m=>m.userData.lightKind==='nav'&&m.material.color.getHex()===0xffffff).position;
assert(tail.x<-20,`tail nav light sits in the aft cone (${tail.x})`);
const beacons=craft.lights.filter(m=>m.userData.lightKind==='beacon').map(m=>m.position);
// Both upper beacons sit on the top skin and the belly beacon is the lowest of the three.
const sorted=[...beacons].sort((a,b)=>a.y-b.y);
assert(sorted[0].y<sorted[1].y-.1,'exactly one beacon is on the belly, below the other two');
assert(Math.abs(sorted[1].y-sorted[2].y)<.02,'the two upper beacons sit at the same height');

// Flashing: navigation steady, beacons and strobes on their own cycles, nothing when lights are off.
const set=(time,lights=true)=>{craft.update({gear:1,flaps:0,engine:0,lights,time},0);return craft.lights.map(m=>m.visible);};
const at=(k,vis)=>craft.lights.filter(m=>m.userData.lightKind===k).map(m=>m.visible);
let v=set(0.05);
assert(at('nav',v).every(Boolean),'navigation lights steady on');
assert(at('beacon',v).every(Boolean),'beacons flash on in the on-phase');
assert(at('strobe',v).every(x=>!x),'strobes off during the beacon phase');
v=set(0.74);
assert(at('beacon',v).every(x=>!x),'beacons off between flashes');
assert(at('strobe',v).every(Boolean),'strobes flash in their own window');
v=set(0.5,false);
assert(craft.lights.every(m=>!m.visible),'lights switch off with the master switch');

console.log('A380 exterior lights passed: 3 navigation, 3 beacons, 3 strobes with real placement and cycles.');
