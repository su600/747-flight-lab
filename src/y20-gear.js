// Visual approximation: the original Y-20 shell already includes wheel fairings.
import * as T from 'three';
export const GEAR={drop:1.38,pivotMain:1.36,pivotNose:1.55,wheelMain:.63,wheelNose:.48,mainRows:[-1.32,0,1.32],mainZ:2.72,spread:.40,mainWidth:.34,noseWidth:.28};
const fraction=gear=>{const x=T.MathUtils.clamp(1-(Number.isFinite(gear)?gear:1),0,1);return x*x*(3-2*x);};
export function buildY20Gear(root,{bodyBox}){
 const y0=bodyBox.min.y,len=bodyBox.max.x-bodyBox.min.x,bottomY=y0-GEAR.drop;
 const top=y0+GEAR.pivotMain,noseTop=y0+GEAR.pivotNose;
 const strutMain=top-bottomY-GEAR.wheelMain,strutNose=noseTop-bottomY-GEAR.wheelNose;
 const wheels=[],rubber=new T.MeshStandardMaterial({color:0x202124,roughness:.92}),metal=new T.MeshStandardMaterial({color:0x65717b,roughness:.52,metalness:.35});
 const cylinder=(parent,r,width,material,x,y,z,axle=false)=>{
  const g=new T.CylinderGeometry(r,r,width,20);if(axle)g.rotateX(Math.PI/2);
  const m=new T.Mesh(g,material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;m.userData.nonStructural=true;parent.add(m);return m;
 };
 const group=(name,x,y,z)=>{const g=new T.Group();g.name=name;g.position.set(x,y,z);root.add(g);return g;};
 const wheel=(parent,x,y,z,r,w)=>{
  const obj=new T.Group(),spin=new T.Group();obj.position.set(x,y,z);parent.add(obj);obj.add(spin);obj.userData.spin=spin;
  cylinder(spin,r,w,rubber,0,0,0,true);cylinder(spin,r*.57,w*1.05,metal,0,0,0,true);wheels.push({obj,radius:r});
 };
 const nose=group('y20-gear-nose',bodyBox.max.x-7.5,noseTop,0);
 cylinder(nose,.105,strutNose,metal,0,-strutNose/2,0);
 cylinder(nose,.075,.44,metal,0,-strutNose,0,true);
 for(const k of [-1,1])wheel(nose,0,-strutNose,k*.22,GEAR.wheelNose,GEAR.noseWidth);
 const mains=[1,-1].map(side=>{
  const g=group('y20-gear-main-'+(side>0?'R':'L'),bodyBox.min.x+.42*len,top,side*GEAR.mainZ);
  for(const x of GEAR.mainRows){
   cylinder(g,.13,strutMain,metal,x,-strutMain/2,0);
   cylinder(g,.10,2*GEAR.spread,metal,x,-strutMain,0,true);
   for(const k of [-1,1])wheel(g,x,-strutMain,k*GEAR.spread,GEAR.wheelMain,GEAR.mainWidth);
  }
  return g;
 });
 const rig={wheels,bottomY,retracted:0,
  // Track the visible wheel envelope in the stationary ground preview only.
  supportY(gear){const r=fraction(gear),a=r*Math.PI/2,c=Math.cos(a),s=Math.sin(a);
   const main=top-(strutMain+GEAR.wheelMain)*c-(GEAR.spread+GEAR.mainWidth/2)*s;
   return Math.min(y0,r<.97?main:y0,r<.85?noseTop-strutNose*c-GEAR.wheelNose:y0);
  },
  update(gear,speed=0,dt=0){
   const r=rig.retracted=fraction(gear);nose.rotation.z=Math.PI/2*r;nose.visible=r<.85;
   mains.forEach((g,i)=>{g.rotation.x=(i===0?1:-1)*Math.PI/2*r;g.visible=r<.97;});
   if(dt>0&&speed!==0)for(const {obj,radius} of wheels)obj.userData.spin.rotation.z=(obj.userData.spin.rotation.z-speed*dt/radius)%(2*Math.PI);
  }
 };
 return rig;
}
