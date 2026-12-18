// Run: node tests/pwa.mjs. Verifies the installable app shell over the real static server.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import http from 'node:http';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','pipe']});
let stdout='',stderr='';child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
const exited=new Promise(resolve=>{child.once('error',error=>resolve({error}));child.once('exit',(code,signal)=>resolve({code,signal}));});
const request=(port,pathname)=>new Promise((resolve,reject)=>{
 const req=http.get({hostname:'127.0.0.1',port,path:pathname,headers:{connection:'close'}},res=>{
  const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));
  res.on('error',reject);res.on('aborted',()=>reject(Error(`aborted: ${pathname}`)));
 });
 req.setTimeout(15000,()=>req.destroy(Error(`timeout: ${pathname}`)));req.on('error',reject);
});

try{
 child.stdout.on('data',data=>stdout+=data);child.stderr.on('data',data=>stderr+=data);
 const port=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error(`server startup timed out: ${stdout} ${stderr}`)),10000);
  child.stdout.on('data',()=>{const m=stdout.match(/http:\/\/localhost:(\d+)\//);if(m){clearTimeout(timer);resolve(Number(m[1]));}});
  exited.then(result=>{clearTimeout(timer);reject(Error(`server exited during startup: ${JSON.stringify(result)} ${stderr}`));});
 });
 const get=path=>request(port,path);
 for(const prefix of ['/lab','/747']){
  const redirect=await get(prefix);assert.equal(redirect.status,308,prefix);assert.equal(redirect.headers.location,'/lab/',prefix);
 }
 const manifest=await get('/lab/manifest.webmanifest');
 assert.equal(manifest.status,200);assert.match(manifest.headers['content-type'],/^application\/manifest\+json\b/);
 const rootManifest=await get('/manifest.webmanifest');assert.equal(rootManifest.status,200);assert.deepEqual(rootManifest.body,manifest.body);
 const data=JSON.parse(manifest.body.toString('utf8'));
 assert.equal(data.name,'747 Flight Lab · 小机长飞行实验室');assert.equal(data.id,'./');assert.equal(data.start_url,'./');assert.equal(data.scope,'./');assert.equal(data.display,'standalone');
 for(const field of ['id','start_url','scope'])assert.equal(new URL(data[field],'http://127.0.0.1/lab/manifest.webmanifest').pathname,'/lab/');
 assert(data.icons.some(icon=>icon.sizes==='192x192'));
 assert(data.icons.some(icon=>icon.sizes==='512x512'&&icon.purpose==='any'));
 assert(data.icons.some(icon=>icon.sizes==='512x512'&&icon.purpose==='maskable'));
 for(const icon of data.icons.filter(icon=>icon.type==='image/png')){
  assert.match(icon.src,/^assets\/pwa\/[\w-]+\.png$/);
  const path=new URL(icon.src,'http://127.0.0.1/lab/manifest.webmanifest').pathname,res=await get(path);
  assert.equal(res.status,200,path);assert.deepEqual(res.body.subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]),path);
  assert.equal(`${res.body.readUInt32BE(16)}x${res.body.readUInt32BE(20)}`,icon.sizes,path);
 }
 const svg=await get('/assets/pwa/plane.svg');assert.equal(svg.status,200);assert.match(svg.headers['content-type'],/^image\/svg\+xml/);assert(svg.body.toString().includes('747'));
 const index=await get('/');assert.equal(index.status,200);assert.match(index.body.toString(),/rel="manifest"[^>]+href="\.\/manifest\.webmanifest"/);assert.match(index.body.toString(),/apple-touch-icon/);assert.match(index.body.toString(),/<a class="brand" href="\/"/);assert.match(index.body.toString(),/serviceWorker\.register\('\.\/sw\.js',\{scope:'\.\/'\}/);
 const labIndex=await get('/lab/');assert.equal(labIndex.status,200);assert.deepEqual(labIndex.body,index.body);
 for(const path of ['/lab/src/main.js','/lab/node_modules/three/build/three.module.js','/lab/sw.js'])assert.equal((await get(path)).status,200,path);
 const worker=await get('/sw.js');assert.equal(worker.status,200);assert.match(worker.headers['content-type'],/^text\/javascript/);assert.match(worker.body.toString(),/addEventListener\('install'/);assert.match(worker.body.toString(),/addEventListener\('fetch'/);assert.match(worker.body.toString(),/offline\.html/);
 // The root scope is required for the bare-domain PWA, but /space must remain a network passthrough.
 const listeners=new Map(),swSelf={location:{href:'http://127.0.0.1/sw.js',origin:'http://127.0.0.1'},addEventListener:(name,fn)=>listeners.set(name,fn)};
 vm.runInNewContext(worker.body.toString(),{self:swSelf,URL});const fetchHandler=listeners.get('fetch');assert(fetchHandler);
 for(const pathname of ['/space/','/space/app.js']){let intercepted=false;fetchHandler({request:{method:'GET',mode:pathname.endsWith('/')?'navigate':'same-origin',url:'http://127.0.0.1'+pathname},respondWith(){intercepted=true;}});assert.equal(intercepted,false,`${pathname} stays outside Flight Lab service-worker routing`);}
 // The same worker installed under /lab/ must cache that sub-path, not host-root URLs.
 const labListeners=new Map(),labShell=[];
 const labSelf={location:{href:'http://127.0.0.1/lab/sw.js',origin:'http://127.0.0.1'},addEventListener:(name,fn)=>labListeners.set(name,fn),skipWaiting:async()=>{}};
 vm.runInNewContext(worker.body.toString(),{self:labSelf,URL,caches:{open:async()=>({addAll:async urls=>labShell.push(...urls)})}});
 let install;labListeners.get('install')({waitUntil:promise=>install=promise});await install;
 assert(labShell.length>0);assert(labShell.every(url=>url.startsWith('http://127.0.0.1/lab/')),labShell.join(', '));
 assert(labShell.includes('http://127.0.0.1/lab/manifest.webmanifest'));
 const offline=await get('/offline.html');assert.equal(offline.status,200);assert(offline.body.toString().includes('恢复网络'));
 const legacy=await get('/747/');assert.equal(legacy.status,200,'legacy /747/ alias remains available');
 console.log('Root and /lab/ PWA manifest, 180/192/512 PNG icons, maskable icon, worker, offline fallback, redirects and legacy /747/ alias passed.');
}finally{
 child.kill('SIGTERM');await exited;
}
