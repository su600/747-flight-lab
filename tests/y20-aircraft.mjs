// Run with: node tests/y20-aircraft.mjs
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {Flight,AIRCRAFT} from '../src/flight.js';
import {profileFor} from '../src/flight/profiles.js';
import {Y20} from '../src/y20-flight.js';
import {CONCORDE} from '../src/concorde-flight.js';
import {LIVERIES} from '../src/aircraft.js';
import {liveryForModel} from '../src/livery-for-model.js';
import {aircraftFiles} from '../src/preload.js';

// Profile selection: each type keeps its own performance numbers.
assert.equal(profileFor('y20'),Y20);assert.equal(profileFor('concorde'),CONCORDE);assert.equal(profileFor('b747'),AIRCRAFT);assert.equal(profileFor('a380'),AIRCRAFT);
assert.equal(Y20.mass,220000,'published MTOW');assert.equal(Y20.engines,4);assert.equal(Y20.engineThrust,133000,'WS-20 class thrust');
assert(Y20.landingMass<Y20.mass&&Y20.wingSpan===50&&Y20.mmo<1,'Y-20 profile sanity');

// Flight physics read the selected profile for mass, including landing mass.
{
 const s=new Flight();s.setAircraftType('y20');s.reset('inspect');assert.equal(s.mass,Y20.mass);
 s.reset('land');assert.equal(s.mass,Y20.landingMass);
 s.reset('free');assert.equal(s.mass,Y20.mass);
 // Full power in free flight is finite, and the aircraft accelerates with the Y-20 thrust figure.
 s.setAircraftType('y20');s.reset('free');s.throttle=1;const v0=s.speed;
 for(let i=0;i<60*20;i++)s.step(1/60,{});
 assert(Number.isFinite(s.speed)&&Number.isFinite(s.altitude)&&!Number.isNaN(s.mach),'finite state under full power');
 assert(s.speed>v0,`accelerates under full power: ${v0} -> ${s.speed}`);
}

// Livery filtering: Y-20 only offers its own scheme, and the 747 paints stay with the 747 family.
{
 const y20=LIVERIES.find(l=>l.id==='Y20_KUNPENG');assert(y20,'Y-20 livery exists');
 assert.equal(liveryForModel(y20,'y20')?.id,'Y20_KUNPENG');
 for(const other of LIVERIES.filter(l=>l.id!=='Y20_KUNPENG'))assert.equal(liveryForModel(other,'y20'),null,`${other.id} hidden on y20`);
}

// Preloaded file list matches the on-disk model, every texture reference resolves, and credit text is present.
{
 const files=aircraftFiles('y20').map(([path])=>path);
 for(const path of files)assert(existsSync('assets/'+path),`missing ${path}`);
 const gltf=JSON.parse(readFileSync('assets/y20/scene.gltf','utf8'));
 for(const image of gltf.images)assert(files.includes('y20/'+image.uri),`texture ${image.uri} is preloaded`);
 assert(gltf.buffers.every(b=>b.uri==='scene.bin'));
 const credit=readFileSync('assets/y20/CREDITS.txt','utf8');
 assert(credit.includes('This work is based on "Xi\'an Y20 "Kunpeng"" (https://sketchfab.com/3d-models/xian-y20-kunpeng-40ce0195eb07494f83304574aafbb3bc) by andertan (https://sketchfab.com/andertan) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)'));
}

// Cargo door geometry and staged motion on a synthetic belly.
{
 const {buildY20CargoRamp,RAMP}=await import('../src/y20-ramp.js');
 const T=await import('three');
 const root=new T.Group();root.updateMatrixWorld(true);
 // Belly at y=2.8 above the ground (contact 0), spanning x -30..0 and z ±3.
 const body=new T.Mesh(new T.BoxGeometry(30,4,6),new T.MeshBasicMaterial());body.position.set(-15,4.8,0);body.updateMatrixWorld(true);root.add(body);
 const area=g=>{
  const a=g.attributes.position,index=g.index;
  const p=i=>new T.Vector3().fromBufferAttribute(a,index?index.getX(i):i);
  let total=0;for(let i=0;i<(index?.count??a.count);i+=3)total+=p(i+1).sub(p(i)).cross(p(i+2).sub(p(i))).length()/2;
  return total;
 };
 const originalArea=area(body.geometry);
 const ramp=buildY20CargoRamp(root,body,{hingeX:-12,contact:0});
 const get=name=>root.getObjectByName('y20-cargo-'+name);
 const center=get('center'),panel=get('center-panel'),opening=get('opening'),deck=get('ramp'),inner=get('inner');
 const leaves=['L','R'].map(side=>get('side-'+side)),toes=['L','R'].map(side=>get('toe-'+side));
 assert(Math.abs(area(body.geometry)+area(panel.geometry)+leaves.reduce((sum,p)=>sum+area(p.children[0].geometry),0)-originalArea)<1e-4,'three doors conserve outer skin area');
 assert.equal(panel.material,body.material);assert.equal(panel.geometry.attributes.uv.count,panel.geometry.attributes.position.count);
 const at=new T.Vector3(-15,-2,0),ray=new T.Raycaster(at,new T.Vector3(0,1,0));
 ramp.update(0);root.updateMatrixWorld(true);
 assert(!opening.visible&&center.visible&&center.position.lengthSq()===0);
 assert.deepEqual(ray.intersectObject(body,false),[],'fixed shell has an aperture');
 assert(ray.intersectObject(panel,false).length,'central exterior panel fills the aperture');
 ramp.update(.15);assert(leaves.every(g=>g.quaternion.w<1)&&center.position.x===0&&deck.rotation.z<0);
 ramp.update(.35);assert(center.position.x>0&&center.position.y>0&&center.visible&&deck.rotation.z===-.4);
 ramp.update(.68);assert(!center.visible&&deck.rotation.z>-.4&&toes.every(g=>g.rotation.z< -2));
 ramp.update(.84);assert(toes.every(g=>g.rotation.z> -2)&&inner.rotation.z===-Math.PI/2);
 ramp.update(1);assert(opening.visible&&toes.every(g=>g.rotation.z===0)&&inner.rotation.z===0);
 assert(Math.abs(deck.rotation.z-T.MathUtils.degToRad(ramp.openAngleDeg))<1e-8);
 const geometry=get('ramp-panel');root.updateMatrixWorld(true);
 assert(new T.Box3().setFromObject(geometry,true).min.y>=RAMP.clearance,'independent ramp stays clear of pavement');
 ramp.update(.35);assert(center.visible&&center.position.x>0&&toes.every(g=>g.rotation.z< -2),'reverse follows the same sequence');
 ramp.update(0);assert(!opening.visible&&leaves.every(g=>g.quaternion.w===1)&&center.position.lengthSq()===0);
 const sim=new Flight();sim.setAircraftType('y20');sim.reset('inspect');
 assert.equal(sim.control('door',1),'');assert(sim.control('gear',0));
 sim.reset('inspect');assert.equal(sim.control('gear',0),'');assert(sim.control('door',1));
}

// Landing gear: retraction angles, visibility, wheel count and ground contact with gear down.
{
 const {buildY20Gear,GEAR}=await import('../src/y20-gear.js');
 const T=await import('three');
 const root=new T.Group();root.updateMatrixWorld(true);
 const body=new T.Mesh(new T.BoxGeometry(47,4,6),new T.MeshBasicMaterial());body.position.set(0,5,0);root.add(body);root.updateMatrixWorld(true);
 const bodyBox=new T.Box3().setFromObject(body);
 const rig=buildY20Gear(root,{bodyBox});
 const wheels=[];root.traverse(o=>{if(o.userData.spin)wheels.push(o);});
 assert.equal(wheels.length,14,'nose 2 + main 2 sides x 3 rows x 2 wheels');
 const nose=root.getObjectByName('y20-gear-nose'),mainR=root.getObjectByName('y20-gear-main-R'),mainL=root.getObjectByName('y20-gear-main-L');
 rig.update(1);assert(Math.abs(nose.rotation.z)<1e-9&&nose.visible&&Math.abs(mainR.rotation.x)<1e-9);
 rig.update(0);assert(Math.abs(nose.rotation.z-Math.PI/2)<1e-9&&!nose.visible,'nose folds forward and hides in the bay');
 assert.equal(rig.retracted,1,'retraction fraction drives ground contact');
 assert(Math.abs(mainR.rotation.x-Math.PI/2)<1e-9&&Math.abs(mainL.rotation.x+Math.PI/2)<1e-9,'main units rotate inward to the fairings');
 rig.update(1);assert.equal(rig.retracted,0);root.updateMatrixWorld(true);
 const lowest=Math.min(...wheels.map(w=>new T.Box3().setFromObject(w).min.y));
 assert(Math.abs(lowest-rig.bottomY)<.02,`wheels reach the gear-down ground datum (${lowest} vs ${rig.bottomY})`);
 assert.equal(rig.supportY(0),bodyBox.min.y);assert.equal(rig.supportY(1),rig.bottomY);
 assert.equal(mainR.visible,true);rig.update(0);assert(!mainR.visible&&!mainL.visible);
 assert(!root.getObjectByName('y20-gear-fairing-R'),'source fairings must not be duplicated');
 assert(GEAR.mainRows.length===3);
}
console.log('Y-20 cargo ramp geometry passed: skin partition and independent outer doors, ramp, treadways and inner-panel sequencing.');
console.log('Y-20 test integration passed: profile selection, flight mass, livery filter, assets and credit.');
