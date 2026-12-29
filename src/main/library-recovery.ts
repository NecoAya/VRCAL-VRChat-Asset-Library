import fs from 'node:fs';
import path from 'node:path';
import type {AppLanguage} from '../shared/contracts';
import {localizeDialogOptions,translate} from '../shared/i18n';
import {probeLibrary,existingLibraryDirectory} from './library-startup';
import {assertUserStorage,type LocationConfig} from './storage';
import {assertSourceSeparation,sourcePathKey} from './source-roots';
import {assertSafeWrite,isWithin} from './safety';
import {Store} from './store';

type Location=LocationConfig & {dataDir:string};
interface RecoveryUI {
 message(options:Electron.MessageBoxOptions):Promise<number>;
 pick(options:Electron.OpenDialogOptions):Promise<string|undefined>;
 activate(location:Location,roots:string[]):void;
}
interface RecoveryOptions {
 previous:Location;
 alternate?:LocationConfig;
 roots:string[];
 language:AppLanguage;
 allowC?:boolean;
}

// Never recreate a disconnected library or pick up leftover SQLite sidecars.
// Directory reservation below is exclusive, even if another process races the dialog.
function recoveryTarget(parent:string,previous:string,roots:string[],allowC:boolean):string {
 const base=assertUserStorage(parent,roots,allowC);
 if(!fs.lstatSync(base).isDirectory()||isWithin(base,previous))throw Error('请在旧资料库以外选择保存位置。');
 for(let index=1;index<=1000;index++){
  const target=path.join(base,'VRChatAssetLibrary'+(index===1?'':'-'+index));
  if(isWithin(previous,target))continue;
  try{fs.lstatSync(target);continue}catch(error:any){if(error.code!=='ENOENT')throw error}
  assertSourceSeparation(target,roots);
  return assertUserStorage(target,roots,allowC);
 }
 throw Error('请选择另一个保存位置。');
}

function createLibrary(target:string,previous:string,roots:string[],allowC:boolean,backup?:ReturnType<typeof Store.prepareImport>):Location {
 assertUserStorage(target,[...roots,previous],allowC);
 fs.mkdirSync(target);
 const owned=fs.lstatSync(target,{bigint:true});
 const file=path.join(target,'library.sqlite');
 let database:fs.BigIntStats|undefined;
 try{
  const store=new Store(target,[]);
  let backupDir:string|undefined;
  try{
   database=fs.lstatSync(file,{bigint:true});
   // Persist [] so a fresh start does not silently scan the default location.
   if(backup)backup.restore(store);else store.saveSettings({roots:[]});
   backupDir=store.settings().backupDir;
  }finally{store.close()}
  const checked=probeLibrary(target,roots,allowC);
  if(!checked.ok)throw Error(checked.reason);
  fs.writeFileSync(assertSafeWrite(path.join(target,'previous-library-location.json'),target,roots),
   JSON.stringify({dataDir:previous},null,2),{flag:'wx'});
  return {dataDir:target,backupDir};
 }catch(error){
  // Only discard the failed attempt's own database. Do not recursively delete
  // anything in a user-selected directory, even on a failed restore.
  try{
   assertUserStorage(target,[...roots,previous],allowC);
   const current=fs.lstatSync(target,{bigint:true});
   if(current.dev===owned.dev&&current.ino===owned.ino&&current.birthtimeNs===owned.birthtimeNs){
    if(database){
     const db=fs.lstatSync(file,{bigint:true});
     if(db.dev===database.dev&&db.ino===database.ino&&db.birthtimeNs===database.birthtimeNs&&db.nlink===1n&&db.isFile())fs.unlinkSync(file);
    }
    fs.rmdirSync(target);
   }
  }catch{}
  throw error;
 }
}

export async function recoverStartup(options:RecoveryOptions,ui:RecoveryUI):Promise<boolean>{
 const {previous,alternate,language,roots,allowC=false}=options,original=previous.dataDir;
 const t=(key:string)=>translate(key,language);
 const message=(box:Electron.MessageBoxOptions)=>ui.message(localizeDialogOptions({...box,noLink:true},language));
 const pick=(box:Electron.OpenDialogOptions)=>ui.pick(localizeDialogOptions(box,language));
 for(;;){
  const check=probeLibrary(original,roots,allowC);
  const other=alternate?.dataDir&&sourcePathKey(alternate.dataDir)!==sourcePathKey(original)&&probeLibrary(alternate.dataDir,roots,allowC).ok?alternate.dataDir:undefined;
  const actions=new Map([['retry','重试原位置'],['locate','重新定位已有资料库']]);
  if(other)actions.set('alternate','使用已找到的资料库');
  actions.set('restore','从备份恢复');
  actions.set('empty','新建空库');
  actions.set('quit','退出');
  const detail=[original,...(check.reason?[t(check.reason)]:[]),...(other?[t('另一个位置记录指向已有资料库：'),other]:[]),
   t('误删后，请先从回收站还原，再重试。有备份可恢复整理记录。新建空库后需要重新添加素材。')].join('\n');
  const answer=await message({type:'warning',title:'重新定位资料库',message:check.ok?'资料库已可用，请重试原位置。':'无法打开上次使用的资料库',
   detail,buttons:[...actions.values()],defaultId:0,cancelId:actions.size-1});
  const action=[...actions.keys()][answer];
  if(!action||action==='quit')return false;
  try{
   if(action==='empty'||action==='restore'){
    const source=action==='restore'?await pick({title:'恢复素材库备份',defaultPath:previous.backupDir,
     properties:['openFile'],filters:[{name:'素材库备份',extensions:['json']}] }):undefined;
    if(action==='restore'&&!source)continue;
    const backup=source?Store.prepareImport(source):undefined;
    const parent=await pick({title:'选择新资料库的上级文件夹（C 盘以外）',properties:['openDirectory','createDirectory']});
    if(!parent)continue;
    const protectedRoots=[...roots,...(backup?.roots??[])];
    const target=recoveryTarget(parent,original,protectedRoots,allowC);
    const description=[...(source?[t('备份文件'),source]:[]),t('新资料库'),target,
     t('旧位置的文件会保留。确认后将切换到新资料库并重启。')].join('\n');
    const confirm=await message({type:'question',title:'新资料库',message:backup?'将备份中的整理记录恢复到新资料库？':'新建空库？原来的标签、收藏和匹配记录不会自动恢复。',
     detail:description,buttons:['取消',backup?'从备份恢复':'新建空库'],defaultId:0,cancelId:0});
    if(confirm!==1)continue;
    const next=createLibrary(target,original,protectedRoots,allowC,backup);
    ui.activate(next,[...protectedRoots,original]);
   }else{
    let selected=action==='retry'?original:other;
    if(action==='locate'){
     const folder=await pick({title:'选择已有资料库文件夹（包含 library.sqlite）',defaultPath:path.dirname(original),properties:['openDirectory']});
     if(!folder)continue;
     selected=existingLibraryDirectory(folder,roots,allowC);
    }
    if(!selected||!probeLibrary(selected,roots,allowC).ok)continue;
    ui.activate({dataDir:selected,backupDir:action==='alternate'?alternate?.backupDir:previous.backupDir},roots);
   }
   return true;
  }catch(error){
   const reason=error instanceof SyntaxError?'不是有效的素材库备份。':error instanceof Error?error.message:'资料库文件暂时无法读取。';
   await message({type:'error',title:'重新定位资料库',message:'未能切换资料库，请检查文件或另选位置。',detail:t(reason),buttons:['确定']});
  }
 }
}
