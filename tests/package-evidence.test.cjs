const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),z=require('node:zlib');
process.env.NODE_ENV='test';
const {Store}=require('../dist/main/main/store'),{Scanner}=require('../dist/main/main/scanner');
const {EnrichmentQueue}=require('../dist/main/main/online'),{matchingCatalog}=require('../dist/main/main/matching-catalog');
const {ProjectSignatures}=require('../dist/main/main/project-signatures');
const {importCompletedDownload}=require('../dist/main/main/booth-import');
function zip(files){
  const content=[],directory=[];let offset=0;
  for(const [name,bytes] of Object.entries(files)){
    const title=Buffer.from(name),data=Buffer.from(bytes),local=Buffer.alloc(30),central=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);
    local.writeUInt32LE(z.crc32(data),14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(title.length,26);
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);local.copy(central,6,4,30);central.writeUInt32LE(offset,42);
    content.push(local,title,data);directory.push(central,title);offset+=local.length+title.length+data.length;
  }
  const cd=Buffer.concat(directory),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(directory.length/2,8);end.writeUInt16LE(directory.length/2,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...content,cd,end]);
}
function unity(...names){
 const blocks=[];
 for(const [i,name] of names.entries()){
  const h=Buffer.alloc(512),data=Buffer.from(name);
  h.write(i.toString(16).padStart(32,'0')+'/pathname');h.write(data.length.toString(8).padStart(11,'0'),124);
  blocks.push(h,data,Buffer.alloc((512-data.length%512)%512));
 }
 return z.gzipSync(Buffer.concat([...blocks,Buffer.alloc(1024)]));
}
function fixture(t){
 const parent=fs.realpathSync(os.tmpdir()),base=fs.mkdtempSync(path.join(parent,'vrcal-evidence-')),root=path.join(base,'collection'),data=path.join(base,'metadata');
 fs.mkdirSync(root);const store=new Store(data,[root]),scanner=new Scanner(store),catalog=matchingCatalog(store);
 const write=(name,bytes)=>{const full=path.join(root,name);fs.mkdirSync(path.dirname(full),{recursive:true});fs.writeFileSync(full,bytes);return full};
 const raw=name=>store.all().find(x=>x.name===name);
 t.after(()=>{store.close();assert.equal(path.dirname(fs.realpathSync(base)),parent);assert(path.basename(base).startsWith('vrcal-evidence-'));fs.rmSync(base,{recursive:true,force:true,maxRetries:3})});
 return {base,root,data,store,scanner,catalog,write,raw};
}
const productPaths=['Assets/CloudLoom/Frost Cape/Avatar.prefab','Assets/CloudLoom/Frost Cape/Mesh.fbx'];
const project={'backup/Assets/avatar.prefab':'','backup/Packages/manifest.json':'{}','backup/ProjectSettings/ProjectVersion.txt':'unity'};
test('project markers have to share a root, including streamed 7z and RAR listings',()=>{
 const p=new ProjectSignatures();
 for(const s of ['x/Assets/a','y/Packages/manifest.json','z/ProjectSettings/ProjectVersion.txt','../y/Assets/file','../y/ProjectSettings/ProjectVersion.txt','x/Library/PackageCache/foo'])p.add(s);
 assert(!p.found);p.add('x\\Library\\ArtifactDB');assert(p.found);
});
test('renamed deep backup past listing limit is hidden on refresh; avatar packages and projects stay visible',async t=>{
 const f=fixture(t),files=Object.fromEntries(Array.from({length:1100},(_,i)=>['backup/Assets/a'+i,'']));
 const p=f.write('Airi_v1.zip',zip({...files,...project})),bytes=fs.readFileSync(p);
 const prior=f.store.upsertScan({path:p,name:'Airi_v1.zip',kind:'archive',size:bytes.length,mtimeMs:0,localCategory:'模型',localAvatars:[],hintUrls:[],group:'test'});
 f.store.updateManual([prior.id],{favorite:true,notes:'keep'});
 f.write('retail.zip',zip({'Assets/CloudLoom/Frost Cape/Cape.prefab':'','Packages/Tool/package.json':''}));
 for(const name of Object.keys(project))f.write('project/'+name.slice(7),'x');
 await f.scanner.scan();assert.deepEqual(f.scanner.progress().errors,[]);
 assert.equal(f.store.stats().projects,1);assert.equal(f.store.stats().materials,1);
 const hidden=f.store.hiddenAssets().items;
 assert.equal(hidden.length,1);assert.equal(hidden[0].id,prior.id);assert.equal(hidden[0].manual.notes,'keep');
 assert(hidden[0].packageEvidence.projectBackup);assert(!f.catalog.get(prior.id));assert(!f.raw('retail.zip').manual.hidden);
 f.store.setHidden([prior.id],false);await f.scanner.scan();assert(f.store.get(prior.id));assert.equal(f.store.hiddenAssets().total,0);
 assert.deepEqual(fs.readFileSync(p),bytes);
});
test('manual wrapper, ZIP with a nested package, and direct app downloads respect the same rules',async t=>{
 const f=fixture(t);
 const dir=path.dirname(f.write('wrapped/save.zip',zip(project)));
 const pack=f.write('Airi.zip',zip({'Airi.unitypackage':unity(...productPaths)}));
 await f.scanner.addPaths([dir,pack]);
 assert(f.raw('wrapped').manual.hidden);
 const item=f.raw('Airi.zip');assert.deepEqual(item.packageEvidence.products,[{author:'CloudLoom',title:'Frost Cape'}]);
 assert(f.store.list({search:'CloudLoom'}).total);
 const download=path.join(f.base,'downloads');fs.mkdirSync(download);
 const file=path.join(download,'snap.zip');fs.writeFileSync(file,zip(project));
 const result=await importCompletedDownload(f.store,file,download,'baidu');assert(f.store.getRaw(result.assetId).manual.hidden);
 assert(!f.catalog.get(result.assetId));
});
test('confirmed exact file contents carry across names without copying manual notes or reviving a rejected candidate',async t=>{
 const f=fixture(t),bytes=unity(...productPaths),url='https://booth.pm/ja/items/9991001';
 f.write('one.unitypackage',bytes);await f.scanner.scan();
 const known=f.raw('one.unitypackage');
 f.store.updateManual([known.id],{sourceUrl:url,notes:'private'});
 f.store.updateOnline(known.id,{url,confirmedSource:true,status:'matched',title:'Frost Cape',author:'CloudLoom'});
 f.write('copy.unitypackage',bytes);f.write('diff.unitypackage',unity(...productPaths,'Assets/CloudLoom/Frost Cape/Other.png'));
 await f.scanner.scan();
 const copy=f.raw('copy.unitypackage');assert.equal(copy.online.url,url);assert(!copy.manual.notes);assert(!copy.online.confirmedSource);assert(!f.raw('diff.unitypackage').online.url);
 f.store.updateOnline(copy.id,{status:'review',rejectedUrls:[url]});await f.scanner.scan();
 assert.equal(f.raw('copy.unitypackage').online.status,'review');
});
async function discover(f,author='CloudLoom',multiple=false){
 const calls=[],product=id=>'https://booth.pm/ja/items/'+id;
 const queue=new EnrichmentQueue({...f.catalog,dataDir:f.data,roots:()=>[f.root],fetch:async url=>{
   calls.push(decodeURIComponent(url));const id=url.split('/').pop();
   const body=url.includes('/search/')?['9991001',...(multiple?['9991002']:[])].map(i=>'<div class="item-card"><a class="item-card__title" href="/ja/items/'+i+'">Frost Cape</a><a class="item-card__shop-name-anchor" href="https://loom.booth.pm/">'+author+'</a></div>').join(''):
    '<script type="application/ld+json">'+JSON.stringify({'@type':'Product',name:'Frost Cape',url:product(id),brand:{name:author,url:'https://loom.booth.pm/'}})+'</script>';
   return new Response(body,{headers:{'content-type':'text/html; charset=utf-8'}});
 },testing:{intervalMs:0,lookup:async()=>['93.184.216.34'],timeoutMs:2000}});
 try{await queue.enqueue();await queue.waitIdle();return calls}finally{queue.stop()}
}
test('inner author and title disambiguate a model-only filename. The private path and credit link stay out of the query',async t=>{
 const f=fixture(t);f.write('Airi.unitypackage',unity(...productPaths,'Assets/lilToon/Shaders/Default.mat'));
 await f.scanner.scan();const calls=await discover(f);
 assert(calls[0].includes('Frost Cape CloudLoom'));assert(calls.every(q=>!q.includes('Assets/')&&!q.includes(f.base)));
 assert.equal(f.raw('Airi.unitypackage').online.status,'matched');assert.equal(f.raw('Airi.unitypackage').online.matchEvidence.method,'child-package');
});
test('different shops, multiple products or tied candidates require review',async t=>{
 for(const mode of ['shop','mixed','tie']){
  const f=fixture(t);f.write('Frost Cape.unitypackage',unity(...productPaths,...(mode==='mixed'?['Assets/AnotherShop/Sunset Dress/Avatar.prefab']:[])));
  await f.scanner.scan();await discover(f,mode==='shop'?'OtherShop':'CloudLoom',mode==='tie');
  assert.equal(f.raw('Frost Cape.unitypackage').online.status,'review',mode);
 }
});
test('explicit marketplace marker stays local, including when wrapped with a package. Evidence survives a backup',async t=>{
 const f=fixture(t);f.write('x/idle.unitypackage',unity(...productPaths));f.write('x/闲鱼-小树工房.png','placeholder');
 await f.scanner.scan();assert.deepEqual(await discover(f),[]);
 const x=f.raw('x');assert.equal(x.online.status,'review');assert.equal(x.packageEvidence.shop,'小树工房');
 const file=path.join(f.base,'backup.json');f.store.exportData(file);
 const copy=new Store(path.join(f.base,'restored'),[f.root]);
 try{copy.importData(file);assert.equal(copy.getRaw(x.id).packageEvidence.shop,'小树工房')}finally{copy.close()}
});

test('shop aliases and title labels are usable, but editions and unverified translations stay separate',()=>{
 const {packageAgrees,packageQueries,packageSuggestion,PackageInspector}=require('../dist/main/main/package-evidence');
 const h={author:"Cloud Loom's Shop",title:'SugarCape'},p={title:'【24アバター対応】✨ Sugar Cape ✨【MA対応】',author:'雲の工房',authorAliases:['cloudloom']};
 assert(packageQueries(h).includes('Sugar Cape'));assert(packageAgrees(h,p));
 for(const title of ['Sugar Cape 2','Sugar Cape Plus','Sugar Cape v2','Sugar Cape【改変版】','Sugar Cape (add-on)'])assert(!packageAgrees(h,{...p,title}),title);
 assert(!packageAgrees(h,{...p,authorAliases:['other']}));
 const a={author:'CloudLoom',title:'Airi Happy Face Animation'},b={...p,title:'【愛莉専用】表情パック'};
 assert(packageQueries(a).includes('愛莉 表情'));assert(!packageAgrees(a,b));assert(packageSuggestion(a,b)>.8);
 const check=new PackageInspector();
 check.add({entries:['Assets/Lovely/Tex/01.png','Assets/Lovely/Expression/a.asset','Assets/matCap/Other/sample.png','Assets/Studio/../../secrets','C:/Users/Person/Assets/Sample/Name/item'].map(name=>({name,size:0,directory:false}))});
 assert.deepEqual(check.result().products,[]);
});
test('a proxy virtual address requires an explicit local proxy and a public product endpoint',()=>{
 const {boothProxyRoute}=require('../dist/main/main/online');
 const url=new URL('https://booth.pm/ja/search/CloudLoom'),ip=['198.18.2.1'],proxy='PROXY 127.0.0.1:8080';
 assert(boothProxyRoute(url,ip,proxy));
 assert(boothProxyRoute(new URL('https://booth.pximg.net/abcdef/i/999999/item_1.jpg'),ip,proxy));
 for(const route of ['DIRECT',proxy+'; DIRECT','PROXY remote:8080',''])assert(!boothProxyRoute(url,ip,route));
 for(const ips of [[],['127.0.0.1'],['10.1.1.1'],['198.18.2.1','192.168.1.10']])assert(!boothProxyRoute(url,ips,proxy));
 for(const target of ['https://booth.pm.invalid/ja/items/9991001','https://booth.pm/login','https://booth.pm/ja/users/1','http://booth.pm/ja/items/9991001'])assert(!boothProxyRoute(new URL(target),ip,proxy));
});
test('a localized title from the right shop beats unrelated credits, and requires user confirmation',async t=>{
 const f=fixture(t);f.write('model.unitypackage',unity('Assets/CloudLoom/Airi Happy Face Animation/Smile.anim'));
 await f.scanner.scan();const x=f.raw('model.unitypackage');
 f.store.upsertScan({...x,hintUrls:['https://dependency.booth.pm/items/5556667']});
 const calls=[];
 const queue=new EnrichmentQueue({...f.catalog,dataDir:f.data,roots:()=>[f.root],resolveProxy:async()=> 'PROXY 127.0.0.1:3210',
  testing:{intervalMs:0,lookup:async()=>['198.18.2.1'],timeoutMs:2000},fetch:async url=>{
    calls.push(decodeURIComponent(url));const title='【愛莉専用】表情パック';
    const html=url.includes('/search/')?decodeURIComponent(url).includes('愛莉 表情')?'<div class="item-card"><a class="item-card__title" href="/ja/items/9992001">'+title+'</a><a class="item-card__shop-name-anchor" href="https://cloudloom.booth.pm/">CloudLoom</a></div>':'<div class="market-items"></div>':
     '<script type="application/ld+json">'+JSON.stringify({'@type':'Product',name:title,url,brand:{name:'CloudLoom'}})+'</script>';
    return new Response(html,{headers:{'content-type':'text/html; charset=utf-8'}});
  }});
 try{await queue.enqueue();await queue.waitIdle();const r=f.raw('model.unitypackage');assert.equal(r.online.status,'review');assert.equal(r.online.candidates[0].url,'https://booth.pm/ja/items/9992001');assert(!calls.some(u=>u.includes('5556667')))}finally{queue.stop()}
});

test('AI fallback searches the official host only, checks a real detail page and can never auto-apply',async t=>{
 for(const mode of ['assist','certain','failed']){
  const f=fixture(t);f.write('clue.zip',zip({'Assets/CloudLoom/Frost Cape/model.fbx':''}));
  await f.scanner.scan();const calls=[];let plans=0;
  const queue=new EnrichmentQueue({...f.catalog,dataDir:f.data,roots:()=>[f.root],
   matchingQueries:async()=>{plans++;if(mode==='failed')throw new Error('provider unavailable');return ['雪のケープ']},
   testing:{intervalMs:0,lookup:async()=>['93.184.216.34'],timeoutMs:2000},fetch:async url=>{
    calls.push(decodeURIComponent(url));const id='9993001',hit=mode==='certain'||decodeURIComponent(url).includes('雪のケープ');
    const html=url.includes('/search/')?hit?'<div class="item-card"><a class="item-card__title" href="/ja/items/'+id+'">Frost Cape</a><a class="item-card__shop-name-anchor" href="https://cloudloom.booth.pm/">CloudLoom</a></div>':'<div class="market-items"></div>':
     '<script type="application/ld+json">'+JSON.stringify({'@type':'Product',name:'Frost Cape',url,brand:{name:'CloudLoom'}})+'</script>';
    return new Response(html,{headers:{'content-type':'text/html; charset=utf-8'}});
   }});
  try{
   await queue.enqueue();await queue.waitIdle();const row=f.raw('clue.zip');
   assert.equal(plans,mode==='certain'?0:1);
   assert.equal(row.online.status,mode==='certain'?'matched':'review');
   assert(calls.every(url=>new URL(url).hostname==='booth.pm'));
   if(mode==='assist'){assert(!row.online.url);assert(calls.some(v=>v.endsWith('/items/9993001')));assert.match(row.online.candidates[0].reason,/AI/)}
  }finally{queue.stop()}
 }
});
