// Visual approximation based on the source tail contour, not engineering drawings.
import * as T from 'three';

export const RAMP={length:6.4,width:3.6,hingeFromTail:12,taper:.085,clearance:.06};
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
 const aperture=[p=>hingeX-p.x,p=>p.x-hingeX+RAMP.length,p=>half+taper(p)-p.z,p=>half+taper(p)+p.z,p=>5.9-p.y];
 const panel=[],shell=[];
 for(let i=0;i<(indices?.count??attrs.position.count);i+=3){
  let poly=[0,1,2].map(j=>read(indices?indices.getX(i+j):i+j));
  for(const distance of aperture){const [inside,outside]=split(poly,distance);if(outside.length>=3)shell.push(outside);poly=inside;if(poly.length<3)break;}
  if(poly.length>=3)panel.push(poly);
 }
 if(!panel.length||!shell.length)throw Error('Y-20 tail skin does not intersect cargo aperture');
 const identity=new T.Matrix4(),origin=new T.Vector3();
 const edge=p=>half+taper(p);
 const center=[],sides=[[],[]];
 for(const poly of panel){
  const [leftKeep,right]=split(poly,p=>edge(p)-.46-p.z);
  const [middle,left]=split(leftKeep,p=>edge(p)-.46+p.z);
  if(middle.length>=3)center.push(middle);
  if(right.length>=3)sides[0].push(right);
  if(left.length>=3)sides[1].push(left);
 }
 if(!center.length||sides.some(s=>!s.length))throw Error('Y-20 rear door split did not match the skin');
 const seam=center.flat().filter(v=>Math.abs(v.p.x-hingeX)<1e-4);
 if(!seam.length)throw Error('Y-20 forward cargo sill missing');
 const floorY=Math.min(...seam.map(v=>v.p.y))+.22;
 const shellGeometry=geometry(shell,toRoot.clone().invert(),origin);
 const part=(name,x,y,z,parent=root)=>{const g=new T.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;};
 const skinPart=(name,polys,parent,offset)=>{
  const m=new T.Mesh(geometry(polys,identity,offset),skin.material);m.name=name;
  m.castShadow=m.receiveShadow=true;parent.add(m);return m;
 };
 const shutter=part('y20-cargo-center',0,0,0);
 skinPart('y20-cargo-center-panel',center,shutter,origin);
 const leaves=sides.map((polys,i)=>{
  const sign=i===0?1:-1,pts=polys.flat().map(v=>v.p);
  // Fit the approximate swing axis to the two ends of the outer skin seam.
  const outer=pts.filter(p=>Math.abs(sign*p.z-edge(p))<1e-4);
  const ends=(outer.length>1?outer:pts).slice().sort((a,b)=>b.x-a.x);
  const front=ends[0],rear=ends.at(-1),axis=front.clone().sub(rear).normalize();
  if(axis.lengthSq()<EPS)axis.set(1,0,0);
  const g=part('y20-cargo-side-'+(sign>0?'R':'L'),front.x,front.y,front.z);
  skinPart(g.name+'-panel',polys,g,front);
  return {g,axis,sign};
 });
 skin.geometry=shellGeometry;g.dispose();

 const bay=part('y20-cargo-opening',0,0,0);
 const liner=new T.MeshStandardMaterial({color:0x444c46,roughness:.92});
 const deckMat=new T.MeshStandardMaterial({color:0x777d7e,roughness:.83});
 const railMat=new T.MeshStandardMaterial({color:0x464f54,roughness:.86});
 const box=(parent,name,w,h,d,x,y,z,mat)=>{
  const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.name=name;m.position.set(x,y,z);
  m.userData.nonStructural=true;m.receiveShadow=true;parent.add(m);return m;
 };
 box(bay,'y20-cargo-floor',4.5,.12,2.55,hingeX+2.25,floorY-.06,0,deckMat);
 box(bay,'y20-cargo-bulkhead',.08,2.50,2.55,hingeX+4.48,floorY+1.23,0,liner);
 for(const z of [-1.29,1.29])box(bay,'y20-cargo-liner',4.5,2.50,.07,hingeX+2.25,floorY+1.23,z,liner);
 box(bay,'y20-cargo-ceiling',4.5,.09,2.55,hingeX+2.25,floorY+2.48,0,liner);
 const inner=part('y20-cargo-inner',hingeX+1.6,floorY+2.42,0,bay);
 box(inner,'y20-cargo-inner-panel',2.23,.085,2.33,1.115,0,0,liner);

 const rampLength=RAMP.length-.9,rampWidth=2.52,toeLength=1.02,toeWidth=.70;
 const ramp=part('y20-cargo-ramp',hingeX,floorY,0,bay);
 box(ramp,'y20-cargo-ramp-panel',rampLength,.15,rampWidth,-rampLength/2,-.075,0,deckMat);
 for(const z of [-1.18,1.18])box(ramp,'y20-cargo-ramp-edge',rampLength,.065,.07,-rampLength/2,.033,z,railMat);
 for(const z of [-.75,.75])box(ramp,'y20-cargo-ramp-track',rampLength,.014,.14,-rampLength/2,.009,z,railMat);
 const toes=[-.69,.69].map((z,i)=>{
  const g=part('y20-cargo-toe-'+(i===0?'L':'R'),-rampLength,0,z,ramp);
  for(const edge of [-1,1])box(g,'y20-cargo-toe-rail',toeLength,.052,.052,-toeLength/2,-.026,edge*toeWidth/2,deckMat);
  for(let n=0;n<=6;n++)box(g,'y20-cargo-toe-rung',.038,.046,toeWidth,-.03-n*(toeLength-.06)/6,-.025,0,deckMat);
  return g;
 });
 const drop=Math.max(0,floorY+contact-RAMP.clearance-.16);
 const openAngle=Math.min(T.MathUtils.degToRad(12),Math.asin(Math.min(1,drop/(rampLength+toeLength))));
 const stage=(t,a,b)=>{const u=T.MathUtils.clamp((t-a)/(b-a),0,1);return u*u*(3-2*u);};
 const update=open=>{
  const t=T.MathUtils.clamp(Number.isFinite(open)?open:0,0,1);
  // Reverse of the recorded close: outer leaves, center plug, lower ramp,
  // paired treadways, then the inner panel. Timing is illustrative.
  const side=stage(t,0,.19),slide=stage(t,.19,.49),lower=stage(t,.49,.76);
  for(const {g,axis,sign} of leaves)g.quaternion.setFromAxisAngle(axis,-sign*T.MathUtils.degToRad(46)*side);
  shutter.position.set((RAMP.length+.22)*slide,.78*slide,0);
  shutter.visible=slide<1;
  bay.visible=t>EPS;
  ramp.rotation.z=T.MathUtils.lerp(-.40,openAngle,lower);
  for(const toe of toes)toe.rotation.z=T.MathUtils.lerp(-Math.PI+.18,0,stage(t,.76,.91));
  inner.rotation.z=T.MathUtils.lerp(-Math.PI/2,0,stage(t,.91,1));
 };
 update(0);
 return {openAngleDeg:T.MathUtils.radToDeg(openAngle),update};
}
