// Y-20 landing gear for the test model. The source mesh has no gear, so the gear is built from
// primitives placed from the fuselage bounds. Layout follows published descriptions: a steerable
// twin-wheel nose unit that retracts forward, and two main units with three double-wheel rows per
// side (14 wheels in total) that rotate 90 degrees inward into side fairings. Dimensions are estimates.
import * as T from 'three';

export const GEAR={strutMain:3,strutNose:2.8,wheelMain:.9,wheelNose:.7,mainRows:[-1.6,0,1.6],mainZ:3.1,wheelSpread:.75,fairingRadius:1.25,fairingLength:7.2};
const ease=x=>x*x*(3-2*x);

// Wheel axle runs along local Z; the spin group turns about that axle.
function wheel(radius,width,material){
 const g=new T.Group(),spin=new T.Group();g.add(spin);
 const tyre=new T.Mesh(new T.CylinderGeometry(radius,radius,width,20).rotateX(Math.PI/2),new T.MeshStandardMaterial({color:0x1a1c1e,roughness:.9}));spin.add(tyre);
 const hub=new T.Mesh(new T.CylinderGeometry(radius*.55,radius*.55,width*1.05,16).rotateX(Math.PI/2),material);spin.add(hub);
 g.userData.spin=spin;
 return g;
}

// bodyBottomY: lowest fuselage point with the gear retracted (root frame).
export function buildY20Gear(root,{bodyBox,nose=null}){
 const y0=bodyBox.min.y,len=bodyBox.max.x-bodyBox.min.x;
 const strutMat=new T.MeshStandardMaterial({color:0x8a9096,roughness:.5,metalness:.4});
 const hubMat=new T.MeshStandardMaterial({color:0x9aa0a6,roughness:.45,metalness:.5});
 const top=y0-.1;
 const xMain=bodyBox.min.x+.42*len;
 const xNose=bodyBox.max.x-7.5;
 const rig={wheels:[],update:null};

 // Nose unit: twin wheels on one strut, folding forward into the nose bay.
 const noseGroup=new T.Group();noseGroup.name='y20-gear-nose';noseGroup.position.set(xNose,top,0);root.add(noseGroup);
 const noseStrut=new T.Mesh(new T.CylinderGeometry(.09,.09,GEAR.strutNose,10),strutMat);noseStrut.position.y=-GEAR.strutNose/2;noseGroup.add(noseStrut);
 const noseBottom=-GEAR.strutNose;
 const noseAxle=new T.Group();noseAxle.position.y=noseBottom;noseGroup.add(noseAxle);
 const noseWheels=[-1,1].map(s=>{const w=wheel(GEAR.wheelNose,.42,hubMat);w.position.z=s*.35;noseAxle.add(w);rig.wheels.push({obj:w,radius:GEAR.wheelNose,side:'nose'});return w;});

 // Main units: one rotating group per side carrying three rows of two wheels.
 const mainSides=[1,-1].map(side=>{
  const g=new T.Group();g.name='y20-gear-main-'+(side>0?'R':'L');g.position.set(xMain,top,side*GEAR.mainZ);root.add(g);
  const legs=new T.Group();g.add(legs);
  GEAR.mainRows.forEach(dx=>{
   const strut=new T.Mesh(new T.CylinderGeometry(.11,.11,GEAR.strutMain,10),strutMat);strut.position.set(dx,-GEAR.strutMain/2,0);legs.add(strut);
   const bogie=new T.Mesh(new T.BoxGeometry(.25,.2,GEAR.wheelSpread*2+.6),strutMat);bogie.position.set(dx,-GEAR.strutMain,0);legs.add(bogie);
   for(const s of [-1,1]){
    const w=wheel(GEAR.wheelMain,.5,hubMat);w.position.set(dx,-GEAR.strutMain,s*GEAR.wheelSpread);legs.add(w);
    rig.wheels.push({obj:w,radius:GEAR.wheelMain,side:'main'});
   }
  });
  // Fairing that the units retract into: a streamlined pod hanging from the fuselage side.
  const pod=new T.Mesh(new T.CapsuleGeometry(GEAR.fairingRadius,GEAR.fairingLength,6,12),new T.MeshStandardMaterial({color:0x6b7468,roughness:.7,metalness:.1}));
  pod.rotation.z=Math.PI/2;pod.position.set(xMain,y0+.2-GEAR.strutMain*.25,side*(GEAR.mainZ+.1));pod.name='y20-gear-fairing-'+(side>0?'R':'L');root.add(pod);
  return g;
 });

 // Lowest point with the gear extended; the root contact uses this so wheels touch the ground.
 const wheelBottom=top-GEAR.strutMain-GEAR.wheelMain;
 rig.bottomY=wheelBottom;
 rig.update=(gear,speed=0,dt=0)=>{
  const r=ease(T.MathUtils.clamp(1-(Number.isFinite(gear)?gear:1),0,1));
  rig.retracted=r;
  noseGroup.rotation.z=Math.PI/2*r;
  mainSides.forEach((g,i)=>{g.rotation.x=(i===0?1:-1)*Math.PI/2*r;});
  // Nose wheels fold into the bay: hide them once folded past 85 per cent.
  noseGroup.visible=r<.85;
  // Wheels roll only when they are on the ground.
  if(dt>0&&speed!==0)for(const w of rig.wheels)w.obj.userData.spin.rotation.z-=(speed*dt)/w.radius;
 };
 rig.retracted=0;
 return rig;
}
