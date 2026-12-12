// Visual approximation based on the source tail contour, not engineering drawings.
import * as T from 'three';

// Side doors are the strips either side of the ramp, sequenced before it (video description).
export const RAMP={length:6.4,width:3.6,hingeFromTail:12,taper:.085,clearance:.06,mainOpenDeg:20,sideWidth:.45,sideOpenDeg:80};
const EPS=1e-6;

// Partition each source triangle against the aperture. The inner and outer pieces
// share exactly the same interpolated positions, UVs and normals at the cut.
function split(poly,distance){
 const inside=[],outside=[];
 for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],da=distance(a.p),db=distance(b.p);
  const ia=da>=-EPS,ib=db>=-EPS;
  (ia?inside:outside).push(a);
  if(ia!==ib){
   const t=T.MathUtils.clamp(da/(da-db),0,1);
   const v={p:a.p.clone().lerp(b.p,t),n:a.n.clone().lerp(b.n,t),uv:a.uv.clone().lerp(b.uv,t)};
   inside.push(v);outside.push(v);
  }
 }
 return [inside,outside];
}
function geometry(polys,fromRoot,offset){
 const positions=[],normals=[],uvs=[],normalMatrix=new T.Matrix3().getNormalMatrix(fromRoot);
 for(const poly of polys)for(let i=1;i+1<poly.length;i++){
  const tri=[poly[0],poly[i],poly[i+1]];
  if(tri[1].p.clone().sub(tri[0].p).cross(tri[2].p.clone().sub(tri[0].p)).lengthSq()<1e-14)continue;
  for(const {p,n,uv} of tri){positions.push(...p.clone().sub(offset).applyMatrix4(fromRoot));normals.push(...n.clone().applyNormalMatrix(normalMatrix));uvs.push(...uv);}
 }
 const g=new T.BufferGeometry();
 for(const [name,values,size] of [['position',positions,3],['normal',normals,3],['uv',uvs,2]])g.setAttribute(name,new T.Float32BufferAttribute(values,size));
 return g;
}

export function buildY20CargoRamp(root,skin,{hingeX,contact}){
 const g=skin?.geometry,attrs=g?.attributes;
 if(!attrs?.position||!attrs.normal||!attrs.uv)throw Error('Y-20 tail skin attributes missing');
 root.updateWorldMatrix(true,true);
 const toRoot=root.matrixWorld.clone().invert().multiply(skin.matrixWorld);
 const normalMatrix=new T.Matrix3().getNormalMatrix(toRoot);
 const indices=g.index, read=i=>({p:new T.Vector3().fromBufferAttribute(attrs.position,i).applyMatrix4(toRoot),n:new T.Vector3().fromBufferAttribute(attrs.normal,i).applyNormalMatrix(normalMatrix),uv:new T.Vector2().fromBufferAttribute(attrs.uv,i)});
 const half=RAMP.width/2,taper=p=>RAMP.taper*(p.x-hingeX);
 // Wide aperture (ramp plus side doors) cuts the shell; the narrow ramp is then split out of it.
 const wide=[p=>hingeX-p.x,p=>p.x-hingeX+RAMP.length,p=>half+RAMP.sideWidth+taper(p)-p.z,p=>half+RAMP.sideWidth+taper(p)+p.z,p=>6-p.y];
 const narrow=[p=>half+taper(p)-p.z,p=>half+taper(p)+p.z];
 const apertures=[],shell=[];
 for(let i=0;i<(indices?.count??attrs.position.count);i+=3){
  let poly=[0,1,2].map(j=>read(indices?indices.getX(i+j):i+j));
  for(const distance of wide){const [inside,outside]=split(poly,distance);if(outside.length>=3)shell.push(outside);poly=inside;if(poly.length<3)break;}
  if(poly.length>=3)apertures.push(poly);
 }
 const panel=[],strips=[];
 for(const aperture of apertures){
  let poly=aperture;
  for(const distance of narrow){const [inside,outside]=split(poly,distance);if(outside.length>=3)strips.push(outside);poly=inside;if(poly.length<3)break;}
  if(poly.length>=3)panel.push(poly);
 }
 if(!panel.length||!shell.length||!strips.length)throw Error('Y-20 tail skin does not intersect cargo aperture');
 const points=panel.flat().map(v=>v.p);
 const seam=points.filter(p=>Math.abs(p.x-hingeX)<1e-4);
 if(!seam.length)throw Error('Y-20 ramp hinge does not meet the extracted skin');
 const hingeY=Math.min(...seam.map(p=>p.y));
 const hinge=new T.Vector3(hingeX,hingeY,0),identity=new T.Matrix4();
 const movingGeometry=geometry(panel,identity,hinge);
 const shellGeometry=geometry(shell,toRoot.clone().invert(),new T.Vector3());
 const pivot=new T.Group();pivot.name='y20-cargo-ramp';pivot.position.copy(hinge);root.add(pivot);
 // Each side door hangs from its outer top edge and swings outward.
 const sideDoors=[1,-1].map(side=>{
  const zEdge=side*(half+RAMP.sideWidth),pieces=strips.filter(poly=>Math.sign(poly.reduce((a,v)=>a+v.p.z,0))===side);
  if(!pieces.length)throw Error('Y-20 side door strip missing');
  const top=Math.max(...pieces.flat().map(v=>v.p.y));
  const pvt=new T.Group();pvt.name='y20-side-door-'+(side>0?'R':'L');pvt.position.set(hingeX,top,zEdge);root.add(pvt);
  const door=new T.Mesh(geometry(pieces,identity,pvt.position),skin.material);door.name=pvt.name+'-panel';door.castShadow=true;door.receiveShadow=true;pvt.add(door);
  return {group:pvt,side};
 });
 const ramp=new T.Mesh(movingGeometry,skin.material);ramp.name='y20-cargo-ramp-panel';ramp.castShadow=true;ramp.receiveShadow=true;pivot.add(ramp);
 skin.geometry=shellGeometry;g.dispose();

 // Recessed cargo compartment: sidewalls, roof and forward bulkhead, with no
 // face over the cutout. It is intentionally an unmarked, simplified interior.
 const recess=new T.Group();recess.name='y20-cargo-opening';root.add(recess);
 const lining=new T.MeshStandardMaterial({color:0x343a38,roughness:.95,side:T.DoubleSide});
 const plate=(parent,w,h,x,y,z,rx=0,ry=0,mat=lining)=>{
  const m=new T.Mesh(new T.PlaneGeometry(w,h),mat);m.userData.nonStructural=true;m.position.set(x,y,z);m.rotation.set(rx,ry,0);parent.add(m);return m;
 };
 const bayLength=4.6,bayWidth=2.45,mid=hingeX-1.65,ceiling=hingeY+2.7,wallHeight=1.7;
 plate(recess,bayLength,bayWidth,mid,ceiling,0,-Math.PI/2);
 for(const z of [-bayWidth/2,bayWidth/2])plate(recess,bayLength,wallHeight,mid,ceiling-wallHeight/2,z);
 plate(recess,bayWidth,wallHeight,mid+bayLength/2,ceiling-wallHeight/2,0,0,Math.PI/2);
 // The inner ramp deck is rigidly attached to the extracted outer panel.
 const aft=Math.min(...points.map(p=>p.x))-hingeX;
 const tip=points.filter(p=>Math.abs(p.x-hingeX-aft)<1e-4);
 const rise=Math.max(0,Math.min(...tip.map(p=>p.y))-hingeY);
 const deckLength=Math.hypot(aft,rise),deck=new T.Mesh(new T.PlaneGeometry(deckLength,2.35),lining);
 deck.name='y20-ramp-deck';deck.userData.nonStructural=true;deck.position.set(aft/2,rise/2+.13,0);
 deck.quaternion.setFromAxisAngle(new T.Vector3(0,0,1),Math.atan2(-rise,-aft)).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2));pivot.add(deck);
 const lowAt=angle=>Math.min(...points.map(p=>hingeY+(p.x-hingeX)*Math.sin(angle)+(p.y-hingeY)*Math.cos(angle)));
 let lo=0,hi=Math.PI/2;
 for(let i=0;i<24;i++){
  const m=(lo+hi)/2;if(lowAt(m)+contact>RAMP.clearance)lo=m;else hi=m;
 }
 // Keep the main door at a shallow loading angle; a separate toe extension then
 // unfolds to the pavement instead of rotating the whole ramp into a steep flap.
 const mainAngle=Math.min(lo,RAMP.mainOpenDeg*Math.PI/180),tipX=Math.min(...points.map(p=>p.x))-hingeX;
 const tipPoints=points.filter(p=>Math.abs(p.x-hingeX-tipX)<1e-4),tipY=Math.min(...tipPoints.map(p=>p.y))-hingeY;
 const tipAtMain=hingeY+tipX*Math.sin(mainAngle)+tipY*Math.cos(mainAngle);
 const toeLength=Math.max(.35,(tipAtMain+contact-RAMP.clearance-.06*Math.cos(lo))/Math.max(.1,Math.sin(lo)));
 const toePivot=new T.Group();toePivot.name='y20-ramp-toe-hinge';toePivot.position.set(tipX,tipY,0);pivot.add(toePivot);
 const toe=new T.Mesh(new T.BoxGeometry(toeLength,.12,RAMP.width*.92),new T.MeshStandardMaterial({color:0x626b60,roughness:.82,metalness:.04}));
 toe.name='y20-ramp-toe';toe.userData.nonStructural=true;toe.position.x=-toeLength/2;toe.castShadow=true;toe.receiveShadow=true;toePivot.add(toe);
 return {openAngleDeg:lo*180/Math.PI,mainOpenAngleDeg:mainAngle*180/Math.PI,toeLength,sideDoorCount:sideDoors.length,update(open){
  const t=T.MathUtils.clamp(Number.isFinite(open)?open:0,0,1),ease=x=>x*x*(3-2*x);
  // Sequence: side doors swing out first, then the lower ramp drops, then the toe unfolds.
  const doorT=ease(Math.min(1,t/.35)),mainT=ease(Math.max(0,Math.min(1,(t-.35)/.45))),toeT=ease(Math.max(0,Math.min(1,(t-.8)/.2)));
  for(const d of sideDoors)d.group.rotation.x=-d.side*RAMP.sideOpenDeg*Math.PI/180*doorT;
  pivot.rotation.z=mainAngle*mainT;
  toePivot.rotation.z=(lo-mainAngle)*toeT;
  toePivot.visible=t>.8;
  recess.visible=deck.visible=t>EPS;
 }};
}
