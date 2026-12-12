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

// Cargo ramp geometry on a synthetic belly: closed it follows the surface, open its aft edge reaches the ground.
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
 const pivot=root.getObjectByName('y20-cargo-ramp'),panel=root.getObjectByName('y20-cargo-ramp-panel');
 const opening=root.getObjectByName('y20-cargo-opening');
 const pos=panel.geometry.attributes.position;
 const sideMeshes=['y20-side-door-L-panel','y20-side-door-R-panel'].map(n=>root.getObjectByName(n));
 assert(sideMeshes.every(Boolean),'both side door panels exist');
 assert(Math.abs(area(body.geometry)+area(panel.geometry)+sideMeshes.reduce((a,m)=>a+area(m.geometry),0)-originalArea)<1e-4,'cut partitions the original skin without overlap or gaps');
 assert.equal(panel.material,body.material);assert.equal(panel.geometry.attributes.uv.count,pos.count);
 const yMin=()=>{root.updateMatrixWorld(true);return Math.min(...Array.from({length:pos.count},(_,i)=>panel.localToWorld(new T.Vector3().fromBufferAttribute(pos,i)).y));};
 ramp.update(0);assert(!opening.visible);assert(Math.abs(yMin()-2.8)<1e-5);
 const at=new T.Vector3(-15,-2,0),ray=new T.Raycaster(at,new T.Vector3(0,1,0));
 assert.deepEqual(ray.intersectObject(body,false),[],'original shell has a real aperture');
 assert(ray.intersectObject(panel,false).length,'closed panel fills the aperture');
 ramp.update(.2);assert(opening.visible&&root.getObjectByName('y20-side-door-R').rotation.x<0&&root.getObjectByName('y20-side-door-L').rotation.x>0,'side doors swing outward first');assert.equal(pivot.rotation.z,0,'ramp waits for side doors');
 ramp.update(.6);assert(pivot.rotation.z>0&&pivot.rotation.z<ramp.mainOpenAngleDeg*Math.PI/180,'then the lower ramp drops');
 ramp.update(1);assert(Math.abs(pivot.rotation.z-ramp.mainOpenAngleDeg*Math.PI/180)<1e-8,'main door stops at a shallow loading angle');
 const toePivot=root.getObjectByName('y20-ramp-toe-hinge'),toe=root.getObjectByName('y20-ramp-toe');assert(toePivot.visible&&toePivot.rotation.z>0);
 assert.equal(ramp.sideDoorCount,2);
 root.updateMatrixWorld(true);const toeBottom=new T.Vector3(-toe.geometry.parameters.width/2,-toe.geometry.parameters.height/2,0).applyMatrix4(toe.matrixWorld);
 assert(Math.abs(toeBottom.y-RAMP.clearance)<.03,`toe extension reaches pavement clearance (${toeBottom.y})`);
 ramp.update(0);assert(!opening.visible&&!toePivot.visible&&pivot.rotation.z===0&&root.getObjectByName('y20-side-door-R').rotation.x===0,'reverse action closes all stages');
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
 assert(lowest<bodyBox.min.y-3,'gear lifts the belly well above the wheels');
 assert(GEAR.mainRows.length===3);
}
console.log('Y-20 cargo ramp geometry passed: closed follows belly, open reaches ground, opening follows the door.');
console.log('Y-20 test integration passed: profile selection, flight mass, livery filter, assets and credit.');
