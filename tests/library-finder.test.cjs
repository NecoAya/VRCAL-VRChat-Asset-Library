const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {SearchIndex}=require('../dist/main/main/search');
const {Store}=require('../dist/main/main/store');
const fs=require('node:fs'),path=require('node:path');

function library(t,rows) {
  const db=new DatabaseSync(':memory:'), index=new SearchIndex(db);
  t.after(()=>{index.close();db.close()});
  index.rebuild(rows.map((row,n)=>({
    id:String(n),kind:'archive',name:'裙装 '+n,path:'A'+n,group:'衣服',size:n,
    mtimeMs:n,missing:false,localCategory:'服装',localAvatars:['Airi'],hintUrls:[],
    manual:{},online:{status:'pending'},updatedAt:'2026-01-01T00:00:00.000Z',
    createdAt:new Date(2026,4,2,12).toISOString(),...row
  })),{},new Map());
  return query=>index.list(query);
}
test('both ends of a calendar range include the full local day', t=>{
  const list=library(t,[[1,23,59,59,999],[2,0],[2,12],[2,23,59,59,999],[3,0]].map(args=>({
    createdAt:new Date(2026,4,...args).toISOString()
  })));
  const q={addedAfter:'2026-05-02',addedBefore:'2026-05-02'};
  assert.deepEqual(list(q).items.map(x=>x.id),['1','2','3']);
  assert.equal(list({addedAfter:'2026-05-03',addedBefore:q.addedBefore}).total,0);
  assert.equal(list({addedBefore:new Date(2026,4,2,12).toISOString()}).total,3);
});
test('recent means local calendar days and not fixed 24-hour intervals', t=>{
  const date=n=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-n);return d.toISOString()};
  const list=library(t,[0,1,6,7,29,30].map(n=>({createdAt:date(n)})));
  for(const [days,count] of [[1,1],[7,3],[30,5]])assert.equal(list({addedWithinDays:days}).total,count);
});
test('kind, exclusion, phrases and member names apply before pagination across a grouped card',t=>{
  const list=library(t,[{kind:'file'}, {manual:{notes:'夏日 旅行'}}, {online:{status:'matched',author:'ＡＢＣ'}},
    {kind:'folder',members:[{kind:'unitypackage',id:'member',name:'dress.unitypackage'}]},{}]);
  assert.equal(list({kind:'archive'}).total,3);
  assert.equal(list({kind:'unitypackage'}).items[0].id,'3');
  const page=list({search:'裙装 Airi',exclude:'abc "夏日 旅行"',limit:1,offset:1});
  assert.equal(page.total,3);assert.equal(page.items[0].id,'3');
  assert.equal(list({exclude:'"夏日 海边"'}).total,5);
  assert.equal(list({exclude:'dress'}).total,4);
});
test('smart filters survive reopening, new downloads, narrowing and backup restore',t=>{
  const base=fs.mkdtempSync(path.join(__dirname,'.fixtures-finder-')),root=path.join(base,'衣服');
  fs.mkdirSync(root);const stores=[];
  const open=name=>{const store=new Store(path.join(base,name),[root]);stores.push(store);return store};
  t.after(()=>{for(const store of stores)try{store.close()}catch{}
    assert.equal(path.dirname(base),__dirname);fs.rmSync(base,{recursive:true,force:true,maxRetries:3})});
  const add=(db,name,kind='archive')=>db.upsertScan({path:path.join(root,name),name,kind,group:'Airi',size:3,mtimeMs:1,localCategory:'服装',localAvatars:['Airi'],hintUrls:[]});
  const first=open('data');const a=add(first,'Airi 礼裙.zip');add(first,'Airi 试用.zip');add(first,'Airi.fbx','file');
  first.updateManual([a.id],{favorite:true,notes:'今天看过'});
  const query={kind:'archive',exclude:'试用',addedWithinDays:7,search:'Airi'};
  const id=first.saveCollection({name:'新衣服',kind:'smart',query}).id;
  assert.deepEqual(first.listCollections()[0].query,query);
  first.close();const db=open('data');
  assert.equal(db.list({collectionId:id}).total,1);add(db,'Airi 外套.zip');
  assert.equal(db.list({collectionId:id}).total,2);
  assert.equal(db.list({collectionId:id,exclude:'外套'}).total,1);
  assert.equal(db.list({collectionId:id,kind:'file'}).total,0);
  assert.equal(db.list({collectionId:id,addedWithinDays:30}).total,2);
  assert.equal(db.get(a.id).manual.notes,'今天看过');
  const backup=path.join(base,'backup.json');db.exportData(backup);
  const target=open('restored');target.importData(backup);
  assert.deepEqual(target.listCollections()[0].query,query);
  assert.equal(target.list({collectionId:id}).total,2);
  assert.equal(target.get(a.id).manual.favorite,true);
});
test('ordered pages keep the correct total and evidence, including late matches', t=>{
  const list=library(t,Array.from({length:250},(_,i)=>({name:'长裙 '+i,manual:{favorite:i%2===0}})));
  const q={sort:'size',favorite:true,search:'长裙',offset:121,limit:2};
  const page=list(q);
  assert.equal(page.total,125);assert.deepEqual(page.items.map(a=>a.id),['6','4']);
  assert.equal(page.items[0].searchEvidence[0].field,'name');
  assert.equal(list({...q,offset:200}).items.length,0);
});

test('broad postings are never truncated and can intersect a rare token or item ID', t=>{
  const list=library(t,Array.from({length:400},(_,n)=>({
    name:'Airi 蓝色 '+n,
    online:n===376?{status:'matched',url:'https://booth.pm/ja/items/1234567'}:{status:'pending'}
  })));
  const all=list({search:'Airi 蓝色',offset:390,limit:10,sort:'size'});
  assert.equal(all.total,400);assert.equal(all.items.at(-1).id,'0');
  assert.equal(list({search:'蓝色 1234567'}).items[0].id,'376');
  assert.equal(list({search:'蓝色 1234567',exclude:'Airi'}).total,0);
  assert.equal(list({search:'Airi',sort:'relevance',offset:350,limit:25}).items.length,25);
});
test('rolling filters advance on the next local day and read older saved date pickers',()=>{
  const {calendarRange,savedDate}=require('../dist/main/shared/library-filter');
  const q={addedWithinDays:7};
  assert.equal(calendarRange(q,new Date(2026,0,4,23)).after,new Date(2025,11,29,0).toISOString());
  assert.equal(calendarRange(q,new Date(2026,0,5,0)).after,new Date(2025,11,30,0).toISOString());
  assert.equal(savedDate('2026-05-02T00:00:00.000Z'),'2026-05-02');
  assert.equal(savedDate('not a date'),undefined);
});
