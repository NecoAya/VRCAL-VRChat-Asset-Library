import fs from 'node:fs';
import {PackageInspector} from './package-evidence';
import {inspectFile} from './package-file';
import type {PackageEvidence} from '../shared/contracts';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {AssetKind,FileListing,ScanProgress,AvatarEvidence,ManualAddResult} from '../shared/contracts';
import {Store,assetId} from './store';
import {inferLocalCategory,inferAvatars,isAvatarName,extractUrls} from './hints';
import {copyCover,isWithin,assertSafeWrite} from './safety';
import {noLinks} from './project-access';
import {normalizeSourceRoots} from './source-roots';
import {readArchive} from './archive-reader';
import {isOrganizationalFolderName,isOrganizationalAsset} from './organization';
import {discoverWrapper,wrapperPathKey,isGenericWrapperName} from './wrappers';
import {isSourceBucketName,sourcePathKey} from './source-roots';
import {pairScanCovers} from './scan-covers';

const ARCHIVES=new Set(['.zip','.rar','.7z']);
const FILES=new Set(['.unitypackage','.fbx','.blend','.vrm','.obj','.psd','.spp','.png','.jpg','.jpeg','.webp','.gif','.bmp','.wav','.mp3','.anim']);
const CACHES=new Set(['library','temp','obj','logs','usersettings','.git','.svn','node_modules','.vs','.vscode','build','builds']);
const SOFTWARE=/^(?:unity(?:hub)?|vrchat[ _-]*creator[ _-]*companion|vrc[ _-]*companion)$/i;
const PREVIEW=/^(?:preview(?:image)?|cover|thumbnail|サムネイル|封面|预览)(?:[-_ .()\d]|$)/i;
const DOC=/(?:read[ _-]?me|説明|说明|booth|网址|url|credit|license|利用規約)/i;
const EXTRACTED_DOWNLOAD=/^.{1,70}--vrcal-unpacked-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const LIMIT=2000;
const pause=()=>new Promise<void>(resolve=>setImmediate(resolve));
const isPackage=(name:string)=>/\.(?:zip|rar|7z|unitypackage)$/i.test(name);
const isImage=(name:string)=>/\.(?:png|jpe?g|webp|gif|bmp)$/i.test(name);
const packagesFirst=<T extends {name:string}>(entries:T[])=>entries.sort((a,b)=>Number(isPackage(b.name))-Number(isPackage(a.name)));
type Metadata={size:number;packageEvidence?:PackageEvidence;urls:string[];preview?:string;localEvidence:AvatarEvidence[];compatibilityComplete:boolean;localNameHints:string[]};
const EVIDENCE_FILE=/\.(?:zip|rar|7z|unitypackage|fbx|blend|vrm|obj|prefab|mat|anim|controller|png|jpe?g|webp|psd|spp)$/i;

export class Scanner {
  private state:ScanProgress={running:false,found:0,current:'',errors:[]};
  private cancelled=false;
  private scanAbort=new AbortController();
  private active:Promise<unknown>|null=null;
  private archiveCache=new Map<string,{size:number;mtimeMs:number;ctimeMs:number;listing:FileListing}>();
  private bucketCache=new Map<string,boolean>();
  private coverPreviews=new Map<string,string>();
  private coverOwners=new Map<string,{source:string;owners:string[]}>();
  private coveredPackages=new Set<string>();
  private processedCompanions=new Set<string>();
  constructor(private store:Store,private onProgress?:(progress:ScanProgress)=>void,private canStart:()=>boolean=()=>true){}
  progress():ScanProgress{return {...this.state,errors:[...this.state.errors]}}
  cancel():void {this.cancelled=true;this.scanAbort.abort()}
  async waitIdle():Promise<void>{if(this.active)await this.active}
  private emit():void {this.onProgress?.(this.progress())}
  scan():Promise<void>{
    if(!this.canStart())return Promise.reject(new Error('正在处理回收站操作，请稍候。'));
    if(this.active)return this.active as Promise<void>;
    this.cancelled=false;this.bucketCache.clear();this.resetCovers();this.scanAbort=new AbortController();this.state={running:true,found:0,current:'',errors:[]};this.emit();
    const work=this.run().finally(()=>{this.state.running=false;this.state.current=this.cancelled?'扫描已取消':'';this.state.finishedAt=new Date().toISOString();this.active=null;this.emit()});
    this.active=work;return work;
  }
  /** Explicit selections are exact read scopes, never their parent directory. */
  addPaths(raw:unknown):Promise<ManualAddResult>{
    if(!this.canStart())return Promise.reject(new Error('正在处理回收站操作，请稍候。'));
    if(this.active)return Promise.reject(new Error('正在扫描或读取素材，请完成后再添加。'));
    if(!Array.isArray(raw)||!raw.length||raw.length>100)return Promise.reject(new Error('每次请选择 1 至 100 个素材文件或文件夹。'));
    let paths:string[];try{paths=normalizeSourceRoots(raw,100)}catch(error){return Promise.reject(error)}
    this.cancelled=false;this.bucketCache.clear();this.resetCovers();this.scanAbort=new AbortController();this.state={running:true,found:0,current:'',errors:[],mode:'manual'};this.emit();
    const work=this.addSelected(paths).finally(()=>{this.state.running=false;this.state.current=this.cancelled?'扫描已取消':'';this.state.finishedAt=new Date().toISOString();this.active=null;this.emit()});
    this.active=work;return work;
  }
  private async addSelected(paths:string[]):Promise<ManualAddResult>{
    const valid:string[]=[],directories=new Set<string>(),seen=new Set<string>(),before=new Set(this.store.all().map(a=>a.id));
    for(const source of paths){
      if(this.cancelled)break;this.state.current=source;this.emit();
      try{
        const settings=this.store.settings();
        if(source===path.parse(source).root||[settings.dataDir,settings.backupDir].some(target=>target&&(isWithin(source,target)||isWithin(target,source))))throw new Error('素材不能是磁盘根目录，也不能与资料库或备份位置重叠。');
        await noLinks(source);const stat=await fsp.lstat(source),name=path.basename(source),extension=path.extname(source).toLowerCase();
        if(!stat.isDirectory()&&!stat.isFile()||stat.isFile()&&!ARCHIVES.has(extension)&&!FILES.has(extension)||CACHES.has(name.toLowerCase())||SOFTWARE.test(name))throw new Error('请选择素材文件夹或受支持的素材文件。');
        // A Unity project can be added whole; its internal caches/assets are not standalone downloads.
        for(let parent=path.dirname(source);parent!==path.dirname(parent);parent=path.dirname(parent))if(await this.project(parent,true))throw new Error('工程内部文件请通过“读取工程内商品”查看，或添加完整工程文件夹。');
        assertSafeWrite(path.join(settings.dataDir,'library.sqlite'),settings.dataDir,['E:\\VRChat',...settings.roots,...(settings.detachedRoots??[]),source]);valid.push(source);if(stat.isDirectory())directories.add(sourcePathKey(source));
      }catch(error){this.error(source,error)}
    }
    const selected=valid.filter(source=>!valid.some(other=>other!==source&&isWithin(source,other)));
    if(selected.length&&!this.cancelled){
      const settings=this.store.settings(),normalRoots=new Set(settings.roots.filter(root=>directories.has(sourcePathKey(root))&&!(settings.directSources??[]).some(direct=>sourcePathKey(direct)===sourcePathKey(root))).map(sourcePathKey));
      this.store.saveSettings({roots:normalizeSourceRoots([...settings.roots,...selected]),directSources:normalizeSourceRoots([...(settings.directSources??[]),...selected.filter(source=>!normalRoots.has(sourcePathKey(source)))])});
      await this.registerCovers(selected.filter(source=>!directories.has(sourcePathKey(source))));
      for(const {source} of packagesFirst(selected.map(source=>({source,name:path.basename(source)})))){if(this.cancelled)break;if(normalRoots.has(sourcePathKey(source))){await this.run([source],seen);continue}const excluded:string[]=[];await this.addListed(source,path.basename(path.dirname(source)),seen,excluded,await this.project(source));if(!this.cancelled){await this.finishCompanions(source,path.basename(path.dirname(source)),seen,excluded);await this.preserveContainedRows(source,seen,excluded);this.store.markScanMissing(source,seen,excluded)}}
    }
    if(!this.cancelled)this.store.reuseConfirmedPackages(seen);
    const ids=[...new Set([...seen].map(id=>this.store.get(id)?.id).filter((id):id is string=>!!id))];
    return {added:ids.filter(id=>!before.has(id)).length,updated:ids.filter(id=>before.has(id)).length,ids,errors:[...this.state.errors],cancelled:this.cancelled};
  }
  private error(location:string,error:unknown):void {if(this.state.errors.length<100)this.state.errors.push(`${location}：${error instanceof Error?error.message:String(error)}`);this.emit()}
  private resetCovers():void {this.coverPreviews.clear();this.coverOwners.clear();this.coveredPackages.clear();this.processedCompanions.clear()}
  /** Pair only supplied paths. Explicit file selections never enumerate siblings. */
  private async registerCovers(files:string[]):Promise<void>{
    const directories=new Map<string,{directory:string;names:string[]}>();
    for(const source of files){if(!this.store.isPathActive(source))continue;const directory=path.dirname(source),key=sourcePathKey(directory),group=directories.get(key)??{directory,names:[]};group.names.push(path.basename(source));directories.set(key,group)}
    for(const {directory,names} of directories.values()){
      if(this.cancelled)return;const candidates=pairScanCovers(names),eligible=new Set(names);
      for(const name of new Set([...candidates.previews.keys(),...candidates.companions])){
        if(this.cancelled)return;const source=path.join(directory,name);
        try{await noLinks(source);const stat=await fsp.lstat(source);if(!stat.isFile()||stat.isSymbolicLink()||isImage(name)&&stat.size>25*1024*1024)eligible.delete(name)}catch{eligible.delete(name)}
      }
      const pairs=pairScanCovers([...eligible]);
      for(const [name,cover] of pairs.previews)this.coverPreviews.set(sourcePathKey(path.join(directory,name)),path.join(directory,cover));
      for(const [name,owners] of pairs.owners){const source=path.join(directory,name);this.coverOwners.set(sourcePathKey(source),{source,owners:owners.map(owner=>sourcePathKey(path.join(directory,owner)))})}
    }
  }
  private async scanEntries(directory:string):Promise<fs.Dirent[]>{
    const entries=await fsp.readdir(directory,{withFileTypes:true});
    await this.registerCovers(entries.filter(entry=>entry.isFile()&&!entry.isSymbolicLink()&&!CACHES.has(entry.name.toLowerCase())&&!SOFTWARE.test(entry.name)).map(entry=>path.join(directory,entry.name)));
    return packagesFirst(entries);
  }
  private suppressCompanion(source:string,seen:Set<string>):boolean {
    const key=sourcePathKey(source),pair=this.coverOwners.get(key);
    if(this.cancelled||!this.store.isPathActive(source)||!pair||!pair.owners.some(owner=>this.coveredPackages.has(owner)&&this.store.isPathActive(owner)))return false;
    const result=this.store.markScanCover(source);this.processedCompanions.add(key);if(result.id)seen.add(result.id);return !result.standalone;
  }
  private async addListed(source:string,group:string,seen:Set<string>,excluded:string[],project=false):Promise<void>{
    if(this.cancelled)return;if(this.suppressCompanion(source,seen))return;
    await this.add(source,group,seen,excluded,project,this.coverPreviews.get(sourcePathKey(source)));
  }
  private async finishCompanions(root:string,group:string,seen:Set<string>,excluded:string[]):Promise<void>{
    for(const [key,pair] of this.coverOwners){if(this.cancelled)return;if(this.processedCompanions.has(key)||!isWithin(pair.source,root)||!pair.owners.some(owner=>this.coveredPackages.has(owner)))continue;await this.addListed(pair.source,group,seen,excluded)}
  }
  private async project(directory:string,ignoreInactive=false):Promise<boolean>{
    const flags=await Promise.all(['Assets','Packages','ProjectSettings'].map(async name=>{const source=path.join(directory,name);if(!ignoreInactive&&!this.store.isPathActive(source))return false;try{const stat=await fsp.lstat(source);return stat.isDirectory()&&!stat.isSymbolicLink()}catch{return false}}));return flags.every(Boolean);
  }
  /** Find category shelves through ordinary parent folders. Engine layouts and
   * loose model sources prove a product boundary, so variants stay one bundle. */
  private async sourceContainer(directory:string,budget={remaining:5000,truncated:false}):Promise<boolean>{
    if(this.cancelled||!this.store.isPathActive(directory))return false;
    const key=sourcePathKey(directory);
    // An explicitly selected unpacked download is one read-only bundle, even when
    // its ZIPs contain category shelves. Naming never grants write/recycle authority.
    if(EXTRACTED_DOWNLOAD.test(path.basename(directory))&&(this.store.settings().directSources??[]).some(source=>sourcePathKey(source)===key))return false;
    const cached=this.bucketCache.get(key);if(cached!==undefined)return cached;
    if(budget.remaining--<=0){if(!budget.truncated)this.error(directory,new Error('目录识别达到本次读取上限，部分子目录尚未识别；请添加更具体的素材目录。'));budget.truncated=true;return false}
    let entries:fs.Dirent[];try{entries=await fsp.readdir(directory,{withFileTypes:true})}catch{return false}
    const category=isSourceBucketName(path.basename(directory));
    const bundle=entries.some(entry=>!entry.isSymbolicLink()&&(entry.isDirectory()&&['assets','packages','projectsettings','textures','shaders'].includes(entry.name.toLowerCase())||entry.isFile()&&(/\.(?:fbx|blend|vrm|obj|spp|prefab|mat|anim|controller)$/i.test(entry.name)||!category&&/\.(?:unitypackage|zip|rar|7z)$/i.test(entry.name))));
    if(bundle){this.bucketCache.set(key,false);return false}
    if(category){
      const products=entries.some(entry=>entry.isDirectory()||entry.isSymbolicLink()||this.store.isPathActive(path.join(directory,entry.name))&&entry.isFile()&&/\.(?:unitypackage|zip|rar|7z)$/i.test(entry.name));
      this.bucketCache.set(key,products);return products;
    }
    for(const entry of entries){
      const source=path.join(directory,entry.name);
      if(!entry.isDirectory()||entry.isSymbolicLink()||!this.store.isPathActive(source)||CACHES.has(entry.name.toLowerCase())||SOFTWARE.test(entry.name))continue;
      if(await this.sourceContainer(source,budget)){this.bucketCache.set(key,true);return true}
    }
    // Cache a negative result only after all eligible branches were inspected.
    // Depth is not a product boundary; the work budget still bounds large trees.
    if(!this.cancelled&&!budget.truncated)this.bucketCache.set(key,false);
    return false;
  }
  private async archiveEvidence(source:string,stat:fs.Stats):Promise<FileListing>{
    const cached=this.archiveCache.get(source);if(cached?.size===stat.size&&cached.mtimeMs===stat.mtimeMs&&cached.ctimeMs===stat.ctimeMs)return cached.listing;
    const extension=path.extname(source).toLowerCase();
    const listing=await readArchive(source,this.store.settings().roots,{inspect:true,limit:1000,maxBytes:32*1024*1024,maxTime:extension==='.unitypackage'?3000:8000,signal:this.scanAbort.signal});
    if(this.archiveCache.size>=300)this.archiveCache.delete(this.archiveCache.keys().next().value!);
    this.archiveCache.set(source,{size:stat.size,mtimeMs:stat.mtimeMs,ctimeMs:stat.ctimeMs,listing});return listing;
  }
  private async metadata(directory:string,hintRoot=directory):Promise<Metadata>{
    const inspector=new PackageInspector();
    inspector.noteName(path.basename(directory));
    let backups=0,otherFiles=0,skipped=false;
    let size=0,count=0,docs=0,archives=0,complete=true;const urls=new Set<string>(),nameHints=new Set<string>();let preview:string|undefined;
    const evidence=new Map<string,AvatarEvidence>();
    const addEvidence=(name:string,file:string,basis:AvatarEvidence['basis'])=>{
      for(const avatar of inferAvatars(name)){const key=`${avatar}:${basis}`,entry=evidence.get(key)??{avatar,files:[],basis};if(entry.files.length<80&&!entry.files.includes(file))entry.files.push(file);evidence.set(key,entry)}
    };
    addEvidence(path.basename(directory),directory,'filename');
    const visit=async(location:string,hintScope=true)=>{
      if(this.cancelled||!this.store.isPathActive(location)||count>=5000){complete=false;return}
      let entries;try{entries=await fsp.readdir(location,{withFileTypes:true})}catch{complete=false;return}
      const hintDepth=isWithin(location,hintRoot)?path.relative(hintRoot,location).split(path.sep).filter(Boolean).length:-1;
      for(const entry of entries){if(this.cancelled||count++>=5000){complete=false;break}if(entry.isSymbolicLink()){complete=false;continue}const source=path.join(location,entry.name);if(!this.store.isPathActive(source))continue;
        if(entry.isDirectory()){
          if(CACHES.has(entry.name.toLowerCase())||SOFTWARE.test(entry.name))continue;
          if(await this.project(source)){complete=false;continue}
          const childHintScope=hintScope&&!['assets','packages','projectsettings'].includes(entry.name.toLowerCase());
          if(childHintScope&&hintDepth>=0&&hintDepth<2&&nameHints.size<20)nameHints.add(entry.name);
          addEvidence(entry.name,source,'filename');await visit(source,childHintScope);continue;
        }
        if(!entry.isFile())continue;
        try{const stat=await fsp.stat(source);size+=stat.size;
          inspector.noteName(entry.name);
          if(!isPackage(entry.name)&&EVIDENCE_FILE.test(entry.name)&&!isImage(entry.name))otherFiles++;
          if(hintScope&&hintDepth>=0&&hintDepth<2&&nameHints.size<20&&(ARCHIVES.has(path.extname(entry.name).toLowerCase())||path.extname(entry.name).toLowerCase()==='.unitypackage'))nameHints.add(entry.name);
          if(EVIDENCE_FILE.test(entry.name)&&!PREVIEW.test(entry.name))addEvidence(entry.name,source,'filename');
          if(!preview&&PREVIEW.test(entry.name)&&/\.(png|jpe?g|webp|gif|bmp)$/i.test(entry.name)&&stat.size<25*1024*1024)preview=source;
          if(docs<12&&DOC.test(entry.name)&&/\.(txt|md|url|html?)$/i.test(entry.name)&&stat.size<128*1024){docs++;for(const url of extractUrls(await fsp.readFile(source,'utf8')))urls.add(url)}
          if(isPackage(entry.name)){
            if(archives++>=16){complete=false;skipped=true;continue}
            try{const listing=await this.archiveEvidence(source,stat);
              if(listing.projectBackup){backups++;nameHints.delete(entry.name);continue}
              inspector.add(listing);
              if(listing.truncated||!listing.entries.length)complete=false;for(const file of listing.entries)if(file.directory||(EVIDENCE_FILE.test(file.name)&&!PREVIEW.test(path.posix.basename(file.name.replace(/\\/g,'/')))))addEvidence(file.name,`${source}!/${file.name}`,'archive-entry')}catch{complete=false}
          }
        }catch{complete=false}
        if(count%100===0)await pause();
      }
    };
    await visit(directory);
    const packageEvidence=inspector.result();
    if(backups&&!skipped&&count<5000&&backups===archives&&!otherFiles)packageEvidence.projectBackup=true;
    else if(backups)packageEvidence.mixed=true;
    for(const name of inspector.packages)if(nameHints.size<20)nameHints.add(name);
    if(count>=5000)this.error(directory,new Error('素材文件读取达到本次上限，部分深层内容尚未读取；请添加更具体的素材目录。'));return {packageEvidence,size,urls:[...urls].slice(0,20),preview,localEvidence:[...evidence.values()],compatibilityComplete:complete&&evidence.size>0,localNameHints:[...nameHints]};
  }
  private async add(source:string,group:string,seen:Set<string>,excluded:string[],project=false,preview?:string):Promise<void>{
    if(this.cancelled||!this.store.isPathActive(source))return;
    this.state.current=source;
    try{
      const stat=await fsp.lstat(source);if(stat.isSymbolicLink()){excluded.push(source);return}
      if(stat.isDirectory()&&!project&&(isOrganizationalFolderName(path.basename(source))||await this.sourceContainer(source))){await this.container(source,group,seen,excluded);return}
      const identityStat=await fsp.lstat(source,{bigint:true}),fileIdentity=identityStat.ino>0n&&identityStat.birthtimeNs>0n?{device:identityStat.dev.toString(),inode:identityStat.ino.toString(),birthtime:identityStat.birthtimeNs.toString()}:undefined;
      const extension=path.extname(source).toLowerCase();
      const kind:AssetKind=project?'unity-project':stat.isDirectory()?'folder':extension==='.unitypackage'?'unitypackage':ARCHIVES.has(extension)?'archive':'file';
      if(isOrganizationalAsset({path:source,name:path.basename(source),kind}))return;
      const containsDetached=this.store.settings().detachedRoots?.some(root=>isWithin(root,source)&&!this.store.isPathActive(root));
      const wrapper=stat.isDirectory()&&!project&&!containsDetached?await discoverWrapper(source,()=>this.cancelled):undefined;
      const name=path.basename(source),details:Metadata=stat.isDirectory()&&!project?await this.metadata(source,wrapper?.contentRoot):{size:stat.isFile()?stat.size:0,urls:[],localEvidence:inferAvatars(name).map(avatar=>({avatar,files:[source],basis:'filename'})),compatibilityComplete:inferAvatars(name).length>0,localNameHints:[]};
      if(wrapper)details.localNameHints=[...new Set([...wrapper.chain.slice(1).map(entry=>path.basename(entry)).filter(name=>!isGenericWrapperName(name)),...details.localNameHints])].slice(0,20);
      if(kind==='archive'||kind==='unitypackage'){
        let listing:FileListing|undefined;
        try{listing=await this.archiveEvidence(source,stat)}catch{details.compatibilityComplete=false}
        if(this.cancelled)return;
        const inspector=new PackageInspector();
        details.packageEvidence=await inspectFile(source,stat.size,listing,this.store.settings().roots,this.scanAbort.signal,inspector);
        if(listing&&!listing.projectBackup){
          details.localNameHints=[...inspector.packages];
          const evidence=new Map(details.localEvidence.map(e=>[e.avatar,e]));
          for(const file of listing.entries){
            if(!file.directory&&(!EVIDENCE_FILE.test(file.name)||PREVIEW.test(path.posix.basename(file.name.replace(/\\/g,'/')))))continue;
            for(const avatar of inferAvatars(file.name)){
              const entry=evidence.get(avatar)??{avatar,files:[] as string[],basis:'archive-entry' as const};
              if(entry.files.length<80)entry.files.push(source+'!/'+file.name);
              evidence.set(avatar,entry);
            }
          }
          details.localEvidence=[...evidence.values()];
          details.compatibilityComplete=!listing.truncated&&listing.entries.length>0&&evidence.size>0;
        }
      }
      if(this.cancelled)return;
      let previewFile:string|undefined;
      if(preview&&stat.isFile()&&isPackage(name))details.preview=preview;
      if(stat.isFile()&&/\.(png|jpe?g|webp|gif|bmp)$/i.test(name)&&stat.size<=25*1024*1024)details.preview=source;
      if(details.preview)try{previewFile=await copyCover(details.preview,this.store.dataDir,this.store.settings().roots)}catch{/* previews never make a source unreadable */}
      if(this.cancelled)return;
      const record=this.store.upsertScan({path:source,name,group,kind,size:stat.isDirectory()?0:details.size,mtimeMs:stat.mtimeMs,localCategory:project?'工程':inferLocalCategory(name,details.localNameHints),localAvatars:[...new Set(details.localEvidence.map(entry=>entry.avatar))],localEvidence:details.localEvidence,compatibilityComplete:details.compatibilityComplete,hintUrls:details.urls,localNameHints:details.localNameHints,fileIdentity,previewFile,wrapper,packageEvidence:details.packageEvidence});
      if(previewFile&&preview&&stat.isFile()&&isPackage(name))this.coveredPackages.add(sourcePathKey(source));
      seen.add(record.id);if(!record.packageEvidence?.projectBackup)this.state.found++;this.emit();await pause();
    }catch(error){excluded.push(source);this.error(source,error)}
  }
  private async container(directory:string,group:string,seen:Set<string>,excluded:string[],budget={remaining:5000}):Promise<void>{
    if(this.cancelled)return;this.store.markScanContainer(directory);if(budget.remaining--<=0){excluded.push(directory);this.error(directory,new Error('目录扫描达到本次读取上限，部分子目录尚未扫描；请添加更具体的素材目录。'));return}
    try{for(const entry of await this.scanEntries(directory)){
      if(this.cancelled)return;if(budget.remaining--<=0){excluded.push(directory);this.error(directory,new Error('目录扫描达到本次读取上限，部分子目录尚未扫描；请添加更具体的素材目录。'));break}const source=path.join(directory,entry.name),extension=path.extname(entry.name).toLowerCase();
      if(!this.store.isPathActive(source)||entry.isSymbolicLink()||CACHES.has(entry.name.toLowerCase())||SOFTWARE.test(entry.name)){excluded.push(source);continue}
      if(entry.isDirectory()){
        if(await this.project(source)){await this.add(source,group,seen,excluded,true);continue}
        if(['assets','packages','projectsettings'].includes(entry.name.toLowerCase())){excluded.push(source);continue}
        if(isOrganizationalFolderName(entry.name)||/^(?:textures?|貼圖|贴图|纹理)$/i.test(entry.name)||await this.sourceContainer(source)){await this.container(source,group,seen,excluded,budget);continue}
        if(/^(?:模型|通用$|优化$|轉模$|转模$|转膜$)/.test(entry.name)||isAvatarName(entry.name)){await this.container(source,entry.name,seen,excluded,budget);continue}
        const nested=await this.discoverProjects(source,excluded);
        if(nested.projects.length){for(const project of nested.projects)await this.add(project,group,seen,excluded,true);for(const archive of nested.archives)await this.addListed(archive,group,seen,excluded)}
        else await this.add(source,group,seen,excluded);
      }else if(entry.isFile()&&(ARCHIVES.has(extension)||FILES.has(extension)&&extension!=='.psd'))await this.addListed(source,group,seen,excluded);
    }}catch(error){excluded.push(directory);this.error(directory,error)}
  }
  private async projectTree(directory:string,group:string,seen:Set<string>,excluded:string[],budget={remaining:5000}):Promise<void>{
    if(this.cancelled)return;if(budget.remaining--<=0){excluded.push(directory);this.error(directory,new Error('工程目录扫描达到本次读取上限；请添加更具体的工程目录。'));return}
    if(await this.project(directory)){await this.add(directory,group,seen,excluded,true);return}
    try{
      for(const entry of await this.scanEntries(directory)){
        if(this.cancelled)return;const source=path.join(directory,entry.name);
        if(!this.store.isPathActive(source)||entry.isSymbolicLink()||CACHES.has(entry.name.toLowerCase())||SOFTWARE.test(entry.name)){excluded.push(source);continue}
        if(entry.isDirectory())await this.projectTree(source,group,seen,excluded,budget);
        else if(entry.isFile()&&isPackage(entry.name))await this.addListed(source,group,seen,excluded);
      }
    }catch(error){excluded.push(directory);this.error(directory,error)}
  }
  private async group(directory:string,group:string,seen:Set<string>,excluded:string[]):Promise<void>{
    try{for(const entry of await this.scanEntries(directory)){
      if(this.cancelled)return;const source=path.join(directory,entry.name),extension=path.extname(entry.name).toLowerCase();
      if(!this.store.isPathActive(source)||entry.isSymbolicLink()||CACHES.has(entry.name.toLowerCase())||SOFTWARE.test(entry.name)){excluded.push(source);continue}
      if(entry.isDirectory())await this.add(source,group,seen,excluded,await this.project(source));
      else if(entry.isFile()&&(ARCHIVES.has(extension)||FILES.has(extension)))await this.addListed(source,group,seen,excluded);
    }}catch(error){excluded.push(directory);this.error(directory,error)}
  }
  private async discoverProjects(directory:string,excluded:string[],budget={remaining:5000}):Promise<{projects:string[];archives:string[]}>{
    const result={projects:[] as string[],archives:[] as string[]};
    if(this.cancelled)return result;
    if(budget.remaining--<=0){excluded.push(directory);this.error(directory,new Error('工程目录识别达到本次读取上限；请添加更具体的工程目录。'));return result}
    if(await this.project(directory)){result.projects.push(directory);return result}
    try{
      const entries=await this.scanEntries(directory);
      for(const entry of entries){
        if(this.cancelled)return result;const source=path.join(directory,entry.name);
        // A downloaded package's internal Assets hierarchy stays aggregated.
        // A full Unity project was already detected before these exclusions.
        if(!this.store.isPathActive(source)||entry.isSymbolicLink()||CACHES.has(entry.name.toLowerCase())||SOFTWARE.test(entry.name)||['assets','packages','projectsettings'].includes(entry.name.toLowerCase())){excluded.push(source);continue}
        if(entry.isDirectory()){const child=await this.discoverProjects(source,excluded,budget);result.projects.push(...child.projects);result.archives.push(...child.archives)}
      }
      if(result.projects.length)for(const entry of entries)if(entry.isFile()&&(ARCHIVES.has(path.extname(entry.name).toLowerCase())||path.extname(entry.name).toLowerCase()==='.unitypackage'))result.archives.push(path.join(directory,entry.name));
    }catch(error){excluded.push(directory);this.error(directory,error)}
    return result;
  }
  private async run(selectedRoots?:string[],visited?:Set<string>):Promise<void>{
    // Nested roots share a pass only if the ancestor can reach them. A detached
    // intermediate scope blocks traversal, so an explicitly active child needs
    // its own pass. Other children must not mark outer aggregation cards missing.
    const scanned=new Set<string>();
    const settings=this.store.settings(),roots=[...new Map(settings.roots.filter(root=>!selectedRoots||selectedRoots.some(selected=>isWithin(root,selected))).map(root=>[sourcePathKey(root),root])).values()],detachedRoots=settings.detachedRoots??[];
    const direct=new Set((settings.directSources??[]).map(sourcePathKey));
    const outerRoots=roots.filter(root=>direct.has(sourcePathKey(root))||!roots.some(other=>other!==root&&this.store.isPathActive(other)&&isWithin(root,other)&&!detachedRoots.some(detached=>isWithin(detached,other)&&isWithin(root,detached)&&!this.store.isPathActive(detached))));
    await this.registerCovers(outerRoots.filter(root=>direct.has(sourcePathKey(root))));
    for(const {source:root} of packagesFirst(outerRoots.map(source=>({source,name:path.basename(source)})))){
      if(this.cancelled)break;if(!this.store.isPathActive(root))continue;const seen=new Set<string>(),excluded:string[]=[];
      try{
        await noLinks(root);const stat=await fsp.lstat(root);if(stat.isSymbolicLink()||!stat.isDirectory()&&!(stat.isFile()&&direct.has(sourcePathKey(root))))throw new Error('素材根目录不是普通文件夹，目录链接不会扫描。');
        if(direct.has(sourcePathKey(root)))await this.addListed(root,path.basename(path.dirname(root)),seen,excluded,await this.project(root));
        else if(await this.project(root))await this.add(root,path.basename(root),seen,excluded,true);
        else if(isOrganizationalFolderName(path.basename(root))||isSourceBucketName(path.basename(root))&&await this.sourceContainer(root))await this.container(root,path.basename(root),seen,excluded);
        else for(const entry of await this.scanEntries(root)){
          if(this.cancelled)break;const source=path.join(root,entry.name),extension=path.extname(entry.name).toLowerCase();
          if(!this.store.isPathActive(source)||entry.isSymbolicLink()||CACHES.has(entry.name.toLowerCase())||SOFTWARE.test(entry.name)){excluded.push(source);continue}
          if(entry.isDirectory()){
            if(await this.project(source))await this.add(source,path.basename(root),seen,excluded,true);
            else if(await this.sourceContainer(source))await this.container(source,path.basename(root),seen,excluded);
            else if(entry.name==='改模')await this.projectTree(source,entry.name,seen,excluded);
            else if(/^(?:模型|通用$|优化$|轉模$|转模$|转膜$)/.test(entry.name)||isAvatarName(entry.name))await this.group(source,entry.name,seen,excluded);
            else {
              const discovered=await this.discoverProjects(source,excluded);
              if(discovered.projects.length){for(const project of discovered.projects)await this.add(project,entry.name,seen,excluded,true);for(const archive of discovered.archives)await this.addListed(archive,entry.name,seen,excluded)}
              else await this.add(source,path.basename(root),seen,excluded);
            }
          }else if(entry.isFile()&&(ARCHIVES.has(extension)||FILES.has(extension)))await this.addListed(source,path.basename(root),seen,excluded);
        }
        if(!this.cancelled){await this.finishCompanions(root,path.basename(root),seen,excluded);await this.preserveContainedRows(root,seen,excluded);this.store.markScanMissing(root,seen,excluded);for(const id of seen)scanned.add(id)}for(const id of seen)visited?.add(id);
      }catch(error:any){if(direct.has(sourcePathKey(root))&&['ENOENT','ENOTDIR'].includes(error.code))this.store.markScanMissing(root,seen,[]);this.error(root,error)}
    }
    if(!this.cancelled&&!visited)this.store.reuseConfirmedPackages(scanned);
  }
  private async preserveContainedRows(root:string,seen:Set<string>,excluded:string[]):Promise<void>{
    const records=this.store.all(),parents=records.filter(record=>seen.has(record.id)&&record.kind==='folder');
    for(const record of records){
      if(this.cancelled)return;
      if(seen.has(record.id)||!isWithin(record.path,root))continue;
      const parent=parents.find(parent=>parent.path!==record.path&&isWithin(record.path,parent.path));if(!parent)continue;
      // Old nested-root scans can leave raw rows below an aggregate folder.
      // Probe only those already-known paths; never invent relationships from
      // a recursive read or mark a live, unproven child as missing.
      const relative=path.relative(parent.path,record.path).split(path.sep);if(relative.length>64){excluded.push(record.path);continue}
      let current=parent.path,live=true,unknown=false;
      try{for(const part of relative){current=path.join(current,part);const stat=await fsp.lstat(current);if(stat.isSymbolicLink()){live=false;unknown=true;break}}}catch(error:any){live=false;unknown=!['ENOENT','ENOTDIR'].includes(error.code)}
      if(live){seen.add(record.id);this.store.updateAvailability(record.id,false)}
      else if(unknown)excluded.push(record.path);
    }
  }
  async files(id:string,extraReadRoots:string[]=[]):Promise<FileListing>{
    const asset=this.store.get(id);if(!asset)throw new Error('素材不存在。');
    const readRoots=[...this.store.settings().roots,...extraReadRoots];
    const allMembers=asset.members??[{id:asset.id,path:asset.path,name:asset.name,kind:asset.kind,missing:asset.missing}],members=allMembers.filter((member,index)=>!allMembers.some((parent,parentIndex)=>!parent.missing&&(wrapperPathKey(member.path)===wrapperPathKey(parent.path)?parentIndex<index:parent.kind==='folder'&&isWithin(member.path,parent.path)))),entries:FileListing['entries']=[];let truncated=false;
    const messages:string[]=[];
    for(const member of members){
      if(member.missing){messages.push(`${member.name}：本地文件缺失。`);continue}
      if(!readRoots.some(root=>isWithin(member.path,root)))throw new Error('素材路径不在已登记的根目录内。');
      try{
        const stat=await fsp.lstat(member.path);if(stat.isSymbolicLink())throw new Error('目录链接不会展开。');
        const extension=path.extname(member.path).toLowerCase();
        const listing=stat.isDirectory()?await directoryFiles(member.path,source=>this.store.isPathActive(source)):['.zip','.unitypackage','.rar','.7z'].includes(extension)?await readArchive(member.path,readRoots,{limit:LIMIT,maxBytes:128*1024*1024,maxTime:30000}):{entries:[{name:member.name,size:stat.size,directory:false}],truncated:false};
        const prefix=members.length>1?member.name+'/':'';
        for(const entry of listing.entries){if(entries.length>=LIMIT){truncated=true;break}entries.push({...entry,name:prefix+entry.name})}
        truncated||=listing.truncated;if(listing.message)messages.push(listing.message);
      }catch(error){messages.push(`${member.name}：${error instanceof Error?error.message:'内容无法读取。'}`)}
      if(entries.length>=LIMIT){truncated=true;break}
    }
    return {entries,truncated,message:[...new Set(messages)].join(' ')};
  }
}

async function directoryFiles(root:string,isActive:(source:string)=>boolean=()=>true):Promise<FileListing>{
  const entries:FileListing['entries']=[];let truncated=false,unreadable=0;
  const visit=async(directory:string)=>{
    if(entries.length>=LIMIT){truncated=true;return}
    let children;try{children=await fsp.readdir(directory,{withFileTypes:true})}catch{unreadable++;return}
    for(const child of children){if(entries.length>=LIMIT){truncated=true;break}if(child.isSymbolicLink()||CACHES.has(child.name.toLowerCase()))continue;
      const source=path.join(directory,child.name);if(!isActive(source))continue;if(child.isDirectory()){entries.push({name:path.relative(root,source),size:0,directory:true});await visit(source)}
      else if(child.isFile())try{entries.push({name:path.relative(root,source),size:(await fsp.stat(source)).size,directory:false})}catch{unreadable++}
    }
  };
  await visit(root);return {entries,truncated,message:[unreadable?'部分文件无法读取。':'',truncated?`文件列表达到 ${LIMIT} 条读取上限，未列出的文件不代表不存在。`:'','Unity 缓存与目录链接已跳过。'].filter(Boolean).join(' ')};
}
