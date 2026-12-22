const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {reviewNumbers,reviewContext,marketRoute,detailEvidence,assessmentInput,parseAssessment}=require('../dist/main/main/deep-match');
const {coverSimilarity}=require('../dist/main/main/cover-match');
const {Store,linkedProductUrl}=require('../dist/main/main/store');
const {AiService}=require('../dist/main/main/ai-service');
const base={id:'x',name:'SnowCharms',kind:'folder',packageEvidence:{products:[{author:'Acorn',title:'SnowCharms'}]},localNameHints:[],hintUrls:[],online:{status:'review'},manual:{}};
const product={url:'https://booth.pm/ja/items/3123456',title:'Winter Bundle',author:'Acorn',description:'SnowCharms\nFullset 購入特典モデル'};
const folder=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vrcal-deep-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir};
test('read bonus evidence only from a verified shop, never as automatic proof',()=>{
 const hit=detailEvidence(base,product);
 assert(hit.review&&hit.value>1);assert.match(hit.reason,/特典/);
 assert.equal(detailEvidence(base,{...product,author:'Another'}).value,0);
});
test('adjacent CJK item numbers are review-only and mixed folders combine clues',()=>{
 const a={...base,name:'挂件3123456.zip',localNameHints:['6543210 accessory']};
 assert.deepEqual(reviewNumbers(a),['3123456']);assert.equal(reviewContext(a).mixed,true);
 assert.deepEqual(reviewNumbers({...a,name:'挂件20250401.zip'}),[]);
 assert.equal(detailEvidence(a,product).review,true);
 assert.equal(reviewNumbers({...a,name:'English3123456'}).length,0);
});
test('use recognized avatar in child names to distinguish same-shop versions',()=>{
 const a={...base,localNameHints:['SnowCharms_For_Maya.unitypackage']};
 const score=title=>detailEvidence(a,{...product,title:'SnowCharms '+title,description:''}).value;
 assert(score('Maya')>score('Airi'));
});
test('Xianyu folders and private material stay out of AI review',()=>{
 for(const x of [{name:'吊坠-闲鱼版.zip'},{hintUrls:['https://www.goofish.com/item?id=12345678']},{packageEvidence:{marketplace:'xianyu',products:[]}}]){
   assert.equal(marketRoute({...base,...x}),'xianyu');assert.equal(assessmentInput({...base,...x},[product]),undefined);
 }
 for(const x of [{kind:'unity-project'},{packageEvidence:{projectBackup:true,products:[]}},{manual:{hidden:true}},{manual:{matchingMode:'manual'}},{missing:true}])
  assert.equal(assessmentInput({...base,...x},[product]),undefined);
});
test('only shortlist indices and enumerated reasons are accepted',()=>{
 assert.deepEqual(parseAssessment({picks:[{index:0,basis:'bonus'}]},1).picks[0],{index:0,basis:'bonus'});
 for(const v of [{url:product.url,picks:[]},{picks:[{index:-1,basis:'bonus'}]},{picks:[{index:1,basis:'identity'}]},{picks:[{index:0,basis:'bonus',url:product.url}]},{picks:[{index:0,basis:'link'}]},{picks:[{index:0,basis:'bonus'},{index:0,basis:'bonus'}]}])assert.throws(()=>parseAssessment(v,1));
});
test('no local paths, comments, arbitrary child names or page URLs in assessment payload',()=>{
 const input=assessmentInput({...base,path:'E:/private/name',manual:{notes:'my-notes'},localNameHints:['my-private-file','SnowCharms Maya']},[{...product,description:'SnowCharms https://invalid.example/test private@example.org'}]);
 assert.deepEqual(input.avatars,['Maya']);assert.doesNotMatch(JSON.stringify(input),/https:|private|notes|example|3123456/);
});
test('cover comparison ignores flat placeholders and differentiates patterns',()=>{
 const a=Buffer.alloc(1024,255),b=Buffer.alloc(1024,255);
 assert.equal(coverSimilarity(a,b),0);
 for(let i=0;i<256;i++)for(let k=0;k<3;k++){a[i*4+k]=i%2*220;b[i*4+k]=220-a[i*4+k]}
 assert(coverSimilarity(a,a)>.99);assert(coverSimilarity(a,b)<.5);
});
test('linked products survive restart, removal and undo without altering the primary',t=>{
 let st;t.after(()=>st?.close());
 const dir=folder(t),lib=path.join(dir,'data'),src=path.join(dir,'assets');fs.mkdirSync(src);
 st=new Store(lib,[src]);
 const {id}=st.upsertScan({path:path.join(src,'sample.zip'),name:'sample.zip',kind:'archive',size:60,mtimeMs:0,localCategory:'模型',localAvatars:[],hintUrls:[],group:'sample'});
 const main='https://booth.pm/ja/items/9123456';st.updateOnline(id,{status:'matched',url:main,candidates:[product]});
 st.setLinkedProduct(id,product.url,true);st.setLinkedProduct(id,'https://shop.booth.pm/items/3123456',true);
 st.setLinkedProduct(id,'https://www.goofish.com/item?id=12345678&tracking=1',true);
 assert.throws(()=>st.setLinkedProduct(id,'https://evil.example/item?id=9',true));
 assert.throws(()=>linkedProductUrl('https://booth.pm.evil.example/items/999999'));
 st.close();st=new Store(lib,[src]);assert.equal(st.get(id).manual.linkedProducts.length,2);
 assert.equal(st.get(id).manual.linkedProducts[0].title,product.title);
 st.setLinkedProduct(id,product.url,false);assert.equal(st.get(id).manual.linkedProducts.length,1);
 st.undoMetadata();assert.equal(st.get(id).manual.linkedProducts.length,2);
 assert.equal(st.get(id).online.url,main);
});
test('assessment requires its own opt-in, uses the shared API budget and reuses valid cached decisions',async t=>{
 const dir=folder(t);let n=0;
 const start=()=>new AiService({dataDir:dir,cipher:{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()},fetchImpl:async(url,opts)=>{
 n++;const body=JSON.parse(opts.body);assert.equal(JSON.parse(body.messages[1].content).candidates.length,1);
 return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"picks":[{"index":0,"basis":"bonus"}]}'}}]}))}});
 let ai=start();t.after(()=>ai.close());const run=()=>ai.assessCandidates(base,[product],new AbortController().signal);
 await ai.updateSettings({enabled:true,matchingEnabled:true,apiKey:'synthetic-test-key',consentVersion:1,dailyCallLimit:1});
 assert.deepEqual(await run(),[]);assert.equal(n,0);
 await assert.rejects(ai.updateSettings({assessmentEnabled:true}));
 await ai.updateSettings({assessmentEnabled:true,consentVersion:1});
 assert.equal((await run())[0].basis,'bonus');ai.close();ai=start();
 assert.equal((await run())[0].basis,'bonus');assert.equal(n,1);
 await ai.updateSettings({assessmentEnabled:false});assert.deepEqual(await run(),[]);
});
