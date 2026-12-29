const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Store}=require('../dist/main/main/store');
const {recoverStartup}=require('../dist/main/main/library-recovery');
const {probeLibrary}=require('../dist/main/main/library-startup');
const {readLocation,writeLocation}=require('../dist/main/main/storage');

function fixture(t){
 const parent=fs.mkdtempSync(path.join(__dirname,'.fixtures-recovery-'));
 const old=path.join(parent,'VRChatAssetLibrary'),pointer=path.join(parent,'location.json'),source=path.join(parent,'assets');
 fs.mkdirSync(source);writeLocation(pointer,{dataDir:old},[source]);
 t.after(()=>{
  assert.equal(path.dirname(fs.realpathSync(parent)),fs.realpathSync(__dirname));
  fs.rmSync(parent,{recursive:true,force:true,maxRetries:5});
 });
 const run=async(steps,options={})=>{
  const dialogs=[],writes=[];
  const ok=await recoverStartup({previous:{dataDir:old},language:'zh-CN',roots:[source],allowC:true,...options},{
   async message(box){
    dialogs.push(box);
    const label=steps.shift();
    assert(label,box.message);
    if(typeof label==='function')return label(box);
    assert(box.buttons.includes(label),JSON.stringify([box.message,label,box.buttons]));
    return box.buttons.indexOf(label);
   },
   async pick(){return steps.shift()},
   activate(loc,roots){assert(probeLibrary(loc.dataDir,roots,true).ok);writeLocation(pointer,loc,roots);writes.push(loc.dataDir)}
  });
  assert.deepEqual(steps,[]);
  assert.equal(writes.length,Number(ok));
  return {ok,dialogs,selected:readLocation(pointer).dataDir};
 };
 return {parent,old,pointer,source,run};
}
function createBackup(f){
 const original=new Store(path.join(f.parent,'original'),[f.source]);
 const file=path.join(f.source,'coat.zip'),backup=path.join(f.parent,'整理备份.vrclib.json');
 fs.writeFileSync(file,'material');
 try{
  const {id}=original.upsertScan({path:file,name:'coat.zip',kind:'archive',size:8,mtimeMs:1,localCategory:'服装',localAvatars:[],hintUrls:[],group:'sample'});
  original.updateManual([id],{notes:'保留备注',favorite:true,tags:['保留标签']});
  original.exportData(backup);
 }finally{original.close()}
 return {backup,file};
}
test('cancel at any picker, confirmation or exit never creates or switches a library',async t=>{
 const f=fixture(t),before=fs.readFileSync(f.pointer);
 const result=await f.run(['重试原位置','重新定位已有资料库',undefined,'从备份恢复',undefined,'新建空库',undefined,'新建空库',f.parent,'取消','退出']);
 assert(!result.ok);
 assert.equal(result.dialogs[0].buttons[result.dialogs[0].cancelId],'退出');
 const confirm=result.dialogs.find(d=>d.type==='question');
 assert.equal(confirm.buttons[confirm.defaultId],'取消');assert.equal(confirm.buttons[confirm.cancelId],'取消');
 assert.deepEqual(fs.readFileSync(f.pointer),before);
 assert.deepEqual(fs.readdirSync(f.parent).sort(),['assets','location.json']);
});
test('empty recovery reserves a new path and remains empty after restart, even with a default root',async t=>{
 const f=fixture(t);
 const {selected}=await f.run(['新建空库',f.parent,'新建空库']);
 assert(!fs.existsSync(f.old));assert.equal(selected,f.old+'-2');
 assert.equal(readLocation(path.join(selected,'previous-library-location.json')).dataDir,f.old);
 const reopened=new Store(selected,[f.source]);
 try{assert.deepEqual(reopened.settings().roots,[]);assert.equal(reopened.all().length,0)}finally{reopened.close()}
});
test('startup restore brings back tags, notes and favorites without touching old sidecars, sources or backup',async t=>{
 const f=fixture(t),{backup,file}=createBackup(f),before=fs.readFileSync(backup);
 fs.mkdirSync(f.old);const leftover=path.join(f.old,'library.sqlite-wal');fs.writeFileSync(leftover,'keep');
 const other=f.old+'-2';fs.mkdirSync(other);fs.writeFileSync(path.join(other,'keep'),'existing');
 const {selected}=await f.run(['从备份恢复',backup,f.parent,'从备份恢复']);
 assert.equal(selected,f.old+'-3');
 assert.equal(fs.readFileSync(file,'utf8'),'material');assert.deepEqual(fs.readFileSync(backup),before);
 assert.deepEqual(fs.readdirSync(f.old),['library.sqlite-wal']);assert.equal(fs.readFileSync(leftover,'utf8'),'keep');
 assert.equal(fs.readFileSync(path.join(other,'keep'),'utf8'),'existing');
 const reopened=new Store(selected,[]);
 try{
  assert.deepEqual(reopened.settings().roots,[f.source]);const [item]=reopened.all();
  assert.equal(item.manual.notes,'保留备注');assert.equal(item.manual.favorite,true);assert.deepEqual(item.manual.tags,['保留标签']);
 }finally{reopened.close()}
});
test('a damaged backup or a protected source cannot become the new library',async t=>{
 const f=fixture(t),{backup}=createBackup(f);
 const bad=backup+'.json';fs.writeFileSync(bad,fs.readFileSync(backup,'utf8').replace('保留备注','更改'));
 const {selected,dialogs}=await f.run(['从备份恢复',bad,'确定','从备份恢复',backup,f.source,'确定','新建空库',f.source,'确定','退出']);
 assert.equal(dialogs.filter(d=>d.type==='error').length,3);
 assert.equal(selected,f.old);assert(!fs.existsSync(f.old));assert.deepEqual(fs.readdirSync(f.source),['coat.zip']);
 const fromBackup=await f.run(['从备份恢复',backup,f.source,'确定','退出'],{roots:[]});
 assert(!fromBackup.ok);assert.deepEqual(fs.readdirSync(f.source),['coat.zip']);
});
test('a failed full restore leaves the previous pointer and no replacement database',async t=>{
 const f=fixture(t),bad=path.join(f.parent,'old.json');
 fs.writeFileSync(bad,JSON.stringify({version:1,format:'vrchat-asset-library',settings:{roots:[]},assets:[{}],covers:{}}));
 const result=await f.run(['从备份恢复',bad,f.parent,'从备份恢复','确定','退出']);
 assert(!result.ok);assert.equal(result.selected,f.old);assert(!fs.existsSync(f.old+'-2'));
});
test('an occupied destination at confirmation time is never reused',async t=>{
 const f=fixture(t),target=f.old+'-2',sentinel=path.join(target,'library.sqlite');
 const result=await f.run(['新建空库',f.parent,box=>{fs.mkdirSync(target);fs.writeFileSync(sentinel,'KEEP');return box.buttons.indexOf('新建空库')},'确定','退出']);
 assert(!result.ok);assert.equal(fs.readFileSync(sentinel,'utf8'),'KEEP');assert.equal(result.selected,f.old);
});
test('alternate, relocation and retry still select only valid existing libraries',async t=>{
 const f=fixture(t),other=path.join(f.parent,'other');new Store(other,[]).close();
 assert.equal((await f.run(['使用已找到的资料库'],{alternate:{dataDir:other}})).selected,other);
 assert.equal((await f.run(['重新定位已有资料库',other])).selected,other);
 assert.equal((await f.run([box=>{new Store(f.old,[]).close();return box.buttons.indexOf('重试原位置')}])).selected,f.old);
});
