// Xi'an Y-20 exterior from the Sketchfab model "Xi'an Y20 Kunpeng" by andertan (CC BY 4.0).
// Credit and licence in assets/y20/CREDITS.txt. This is a test integration: the model has no
// landing gear rig, so gear, wheel and cockpit animation are not simulated.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Aircraft} from './aircraft.js';
import {Y20} from './y20-flight.js';
import {buildY20CargoRamp,RAMP} from './y20-ramp.js';
import {buildY20Gear} from './y20-gear.js';

export const Y20_ASSET='/assets/y20/scene.gltf';
export const Y20_LIVERIES=['Y20_KUNPENG'];

// Real published dimensions, metres: length 47 m, wingspan 50 m, height 14.9 m.
const LENGTH=47,SPAN=50,HEIGHT=14.9;

export class Y20Aircraft extends Aircraft{
 constructor(options={}){
  super(options);this.type='y20';this.modelLabel='Y-20';this.livery='Y20_KUNPENG';this.disposed=false;this.loading=false;this.loaded=false;
  this.textureTimeoutMs=options.textureTimeoutMs??30000;this.setCabinTime=()=>{};
 }
 async load(){
  if(this.disposed||this.loading||this.loaded)throw Error('Y-20 already loading, loaded or disposed');
  this.loading=true;
  try{
   const gltf=await new GLTFLoader().loadAsync(Y20_ASSET,undefined);
   if(this.disposed)throw Error('Y-20 load cancelled');
   const model=gltf.scene;this.model=model;
   // The source is Z-up in glTF terms (root matrix), nose at +X. Aircraft.native
   // rotates the airframe by 180 degrees, so pre-rotate the model to put its nose at -X.
   const holder=new T.Group();holder.rotation.y=Math.PI;holder.add(model);this.native.add(holder);
   this.root.updateMatrixWorld(true);
   const raw=new T.Box3().setFromObject(this.root).getSize(new T.Vector3());
   this.rawDimensions=raw.clone();
   this.native.scale.set(LENGTH/raw.x,HEIGHT/raw.y,SPAN/raw.z);
   this.root.updateMatrixWorld(true);
   // Body bounds without gear give the belly height; the gear then sets the ground contact.
   const bodyBox=new T.Box3().setFromObject(this.root);
   this.gearRig=buildY20Gear(this.root,{bodyBox});
   this.root.updateMatrixWorld(true);
   const box=new T.Box3().setFromObject(this.root);
   this.contact=-box.min.y;this.gearDownContact=this.contact;this.beltContact=-bodyBox.min.y;this.dimensions=box.getSize(new T.Vector3());
   // Rear ramp follows the belly; the shared door control (sim.door) drives it.
   this.cargoRamp=buildY20CargoRamp(this.root,model.getObjectByName('Object_6'),{hingeX:bodyBox.min.x+RAMP.hingeFromTail,contact:this.contact});
   // Use the actual wing extremities rather than placing nav lights under the wings.
   const relative=this.root.matrixWorld.clone().invert(),p=new T.Vector3();
   const tips=[new T.Vector3(0,0,Infinity),new T.Vector3(0,0,-Infinity)];
   model.traverse(o=>{if(o.isMesh){
    o.castShadow=o.receiveShadow=true;
    const a=o.geometry.attributes.position,m=relative.clone().multiply(o.matrixWorld);
    for(let i=0;i<a.count;i++){
     p.fromBufferAttribute(a,i).applyMatrix4(m);
     if(p.z<tips[0].z)tips[0].copy(p);if(p.z>tips[1].z)tips[1].copy(p);
    }
   }});
   this.wingtipPoints=tips;
   for(const [p,color] of [[this.wingtipPoints[0],0xff3333],[this.wingtipPoints[1],0x33ff99]]){
    const m=new T.Mesh(new T.SphereGeometry(.19,8,8),new T.MeshBasicMaterial({color}));m.position.copy(p);this.root.add(m);this.lights.push(m);
   }
   this.enginePoints=[];this.wheelContacts=[];
   this.loaded=true;this.update({gear:1,lights:true},0);
   return this;
  }catch(error){this.dispose();throw error;}finally{this.loading=false;}
 }
 update(s,dt=0){
  super.update(s,dt);this.cargoRamp?.update(s.door??0);this.gearRig?.update(s.gear??1,s.onGround?(s.speed||0):0,dt);
  // On the ground a retracted gear lets the belly rest on the pavement; in the air the contact
  // datum stays at the gear-down value so retraction never changes altitude.
  if(s.onGround&&this.gearRig)this.contact=this.gearDownContact+(this.beltContact-this.gearDownContact)*this.gearRig.retracted;
 }
 async setLivery(id){
  if(!Y20_LIVERIES.includes(id))return false;
  if(!this.loaded||this.disposed)throw Error('Y-20 is not ready');
  this.livery=id;return true;
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;this.liveryRequest++;
  const geometries=new Set(),materials=new Set(),textures=new Set();
  this.root.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);for(const m of [o.material].flat())if(m){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}}});
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());this.root.removeFromParent();
 }
}
export const Y20_PROFILE=Y20;
