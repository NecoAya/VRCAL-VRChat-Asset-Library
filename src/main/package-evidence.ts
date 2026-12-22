import type {FileListing,PackageEvidence,PackageIdentity,ProductCandidate} from '../shared/contracts';
import {canonicalCreator,candidateScore,searchClue} from './matching';
import {isAvatarName} from './hints';

const reserved=/^(?:assets?|packages?|library|editor|scripts?|examples?|plugins?|default|models?|prefabs?|textures?|materials?|shaders?|animations?|samples?|resources?|thirdparty|version|tools?|particles?|fbx|unity|unitychan|vrcsdk|vrchat|vrchatavatars|vrm|univrm|liltoon|lilxyzw|poiyomi|modularavatar|nadena|vrcfury|avatartools|readme|common|shared|vpm|gizmos|images?|icons?|data|users?|documents|downloads?|desktop|backup|temp|projectsettings|newfolder|新建文件夹|素材|自作|私用|备份|工程|改模|模型|服装|动作|衣装|贴图|插件|工具|通用|共通|tex|mat|matcap|texmat|fbxprefab|fxanimation|expressions?|animator|controllers?|mesh(?:es)?|physbones?|etc|setup|menu[s]?|mask|fx|hdiff|gimmicks?|poiyomishaders|linktogumroad|liquidparticle|动画|ギミック)$/i;
const key=canonicalCreator;
const valid=(v:unknown):v is string=>typeof v==='string'&&v.length<=72&&/^[\p{L}\p{M}\p{N} ._&'’!+#()「」【】\-]+$/u.test(v)
  &&!/(?:\d{6}|https?|www\.|[.](?:cs|dll|json|fbx|prefab|asset|png|mat|anim|txt|com|net|org|zip|psd)$|^com\.)/i.test(v)
  &&!reserved.test(key(v))&&/\p{L}/u.test(v);
const usable=(v:string)=>valid(v)&&key(v).length>=(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(v)?2:3);
function titlePart(value:string){
  return value.replace(/^[A-Z]{1,4}\d{2,4}[_ -]+/,'').replace(/^\d{1,3}[._ ]+/,'').replace(/_/g,' ').replace(/\s+/g,' ').trim();
}
function identity(author:string,title:string):PackageIdentity|undefined{
  author=author.normalize('NFKC').replace(/^[#!@]+/,'').trim();
  title=titlePart(title.normalize('NFKC'));
  if(!usable(author)||!usable(title)||isAvatarName(author)||key(author)===key(title))return;
  return {author,title};
}
export function cleanPackageEvidence(value:unknown):PackageEvidence|undefined{
  if(!value||typeof value!=='object')return;
  const v=value as PackageEvidence;
  if(v.projectBackup===true)return {products:[],projectBackup:true};
  const out:PackageEvidence={products:[]};
  if(Array.isArray(v.products))for(const pair of v.products.slice(0,5)){
    if(typeof pair?.author!=='string'||typeof pair?.title!=='string')continue;
    const item=identity(pair.author.slice(0,80),pair.title.slice(0,80));if(item)out.products.push(item);
  }
  if(v.marketplace==='xianyu'){out.marketplace='xianyu';if(valid(v.shop))out.shop=v.shop}
  if(v.mixed===true||out.products.length>1)out.mixed=true;
  if(typeof v.fingerprint==='string'&&/^[0-9a-f]{64}$/.test(v.fingerprint))out.fingerprint=v.fingerprint;
  return out;
}
export function mergePackages(values:(PackageEvidence|undefined)[]):PackageEvidence|undefined {
  const evidence=values.filter((v):v is PackageEvidence=>!!v);
  if(!evidence.length)return;
  const out:PackageEvidence={products:[]};
  if(evidence.some(v=>v.projectBackup))return {products:[],projectBackup:true};
  const map=new Map<string,PackageIdentity>();
  for(const v of evidence)for(const p of v.products)map.set(key(p.author)+'/'+key(p.title),p);
  out.products=[...map.values()].slice(0,5);
  if(map.size>1||evidence.some(v=>v.mixed))out.mixed=true;
  const market=evidence.find(v=>v.marketplace);
  if(market){out.marketplace='xianyu';out.shop=market.shop}
  return out;
}

/** Keep two public-facing segments only. No raw project paths or scripts enter a query. */
export class PackageInspector {
  private seen=new Map<string,PackageIdentity>();
  private sellers=new Set<string>();
  private market=false;
  private overflow=false;
  readonly packages=new Set<string>();
  noteName(name:string){
    if(!/(?:闲鱼|閑魚|goofish|xianyu)/i.test(name))return;
    this.market=true;
    const shop=name.match(/^(?:闲鱼|閑魚)[-_ ]+(.{2,48})\.(?:png|jpg|jpeg|webp)$/i)?.[1];
    if(shop&&valid(shop))this.sellers.add(shop);
  }
  add(listing:FileListing){
    if(listing.projectBackup)return;
    for(const raw of [...listing.entries.map(e=>e.name),...(listing.innerPaths??[])]){
      const parts=raw.replace(/\\/g,'/').replace(/^(\.\/)+/,'').split('/');
      if(parts.length>40||!parts[0]||parts.some(v=>v==='..'||/[:\0\r\n]/.test(v)))continue;
      const leaf=parts.at(-1)!;
      this.noteName(leaf);
      const root=parts.findIndex(p=>p.toLowerCase()==='assets');
      if(root<0){
        if(this.packages.size<12&&parts.length<=4&&/\.unitypackage$/i.test(leaf)&&leaf.length<=100)this.packages.add(leaf);
        continue;
      }
      if(root>2||parts.length<root+4)continue;
      const pair=identity(parts[root+1],parts[root+2]);if(!pair)continue;
      const k=key(pair.author)+'/'+key(pair.title);
      if(this.seen.size>=32&&!this.seen.has(k)){this.overflow=true;continue}
      this.seen.set(k,pair);
    }
  }
  result():PackageEvidence{
    const products=[...this.seen.values()];
    const result:PackageEvidence={products:products.slice(0,5)};
    if(products.length>1||this.overflow||this.sellers.size>1)result.mixed=true;
    if(this.market){result.marketplace='xianyu';if(this.sellers.size===1)result.shop=[...this.sellers][0]}
    return result;
  }
}
function shopKeys(value:string){
  return value.normalize('NFKC').split(/[/／|｜]/).flatMap(part=>{
    const plain=part.trim().replace(/(?:['’]s)?[\s_-]+(?:shop|store|tools)$/i,'');
    return [key(part),...(key(plain).length>=3?[key(plain)]:[])];
  }).filter(Boolean);
}
export function sameShop(h:PackageIdentity,p:ProductCandidate){
  const keys=shopKeys(h.author);
  return [p.author,...(p.authorAliases??[])].some(a=>a&&shopKeys(a).some(v=>keys.includes(v)));
}
// Remove display ornaments and compatibility labels only. Edition words and numbers
// stay in the title, so an ordinary pack cannot become its "Plus" or "2" edition.
function displayTitle(value:string){
  return value.normalize('NFKC')
    .replace(/[【\[]\s*(?:(?:\d+|複数|all)\s*(?:avatars?|アバター|体|モデル)(?:対応)?|(?:MA|VRC|VRChat|Modular\s*Avatar|Unity)(?:対応)?|free|無料|オリジナル3Dモデル)\s*[】\]]/gi,' ')
    .replace(/(?:^|\s)\d+[\s-]*(?:avatars?|アバター対応)(?=\s|$)/gi,' ')
    .replace(/[~〜]([^~〜]{1,24})[~〜]\s*$/u,' ')
    .replace(/^\s*(?:動く[!！]+|汎用|Customizable\s+)/i,'').trim();
}
const splitCase=(s:string)=>s.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2');
const avatarNames:Record<string,string>={ichigo:'イチゴ',airi:'愛莉',maya:'舞夜',shinano:'しなの',manuka:'マヌカ',kaguya:'輝夜',chiffon:'シフォン',misaki:'海咲',moe:'萌',kikyo:'桔梗',rindo:'竜胆',selestia:'セレスティア',eku:'エク',lumina:'ルミナ',lime:'ライム',rurune:'ルルネ',mizuki:'瑞希',shinra:'森羅'};
const kinds:[RegExp,string][]=[[/\b(?:face animation|expressions?)\b/i,'表情'],[/\bmake ?up\b/i,'メイク'],[/\b(?:eye texture|eyes)\b/i,'アイテクスチャ'],[/\b(?:outfit|costume)\b/i,'衣装'],[/\bstockings?\b/i,'ストッキング'],[/\bface tracking\b/i,'フェイストラッキング']];
function localized(title:string){
  const avatar=title.toLowerCase().match(/[a-z]+/g)?.map(token=>Object.hasOwn(avatarNames,token)?avatarNames[token]:undefined).find(Boolean);
  const kind=kinds.find(([re])=>re.test(title))?.[1];
  if(avatar&&kind)return {avatar,kind};
}
export function packageAgrees(h:PackageIdentity,p:ProductCandidate):boolean{
  if(!sameShop(h,p)||!usable(h.title)||/^(?:dress|hair|outfit|clothes|avatar|pack|makeup|skin|accessories|衣装|靴|表情)$/i.test(key(h.title)))return false;
  return [p.title,...(p.titleAliases??[])].some(t=>{
    const title=displayTitle(t);
    if(key(title)===key(h.title)||key(t)===key(h.title))return true;
    if(isAvatarName(h.title)){
      if(!/オリジナル3Dモデル|original 3d model/i.test(t.normalize('NFKC')))return false;
      const jp=avatarNames[key(h.title)];
      return !!jp&&key(title).replace(key(jp),'')===key(h.title);
    }
    if(key(title).startsWith(key(h.title))&&key(title)!==key(h.title))return false;
    return candidateScore(h.title,{...p,title,titleAliases:[]})>=.95;
  });
}
// Translated searches can find a candidate, but cannot prove an exact edition.
export function packageSuggestion(h:PackageIdentity,p:ProductCandidate):number{
  if(packageAgrees(h,p))return 1;
  const names=[p.title,...(p.titleAliases??[])];
  const fallback=names.some(t=>key(t)===key(h.title)) ? .82 : Math.min(.82,candidateScore(h.title,p));
  if(!sameShop(h,p))return fallback;
  const local=localized(splitCase(h.title));
  if(local&&names.some(t=>t.includes(local.avatar)&&t.includes(local.kind)))return .88;
  if(key(h.title).length>=5&&names.some(t=>key(t).includes(key(h.title))))return .84;
  return fallback;
}
export function packageQueries(h:PackageIdentity):string[]{
  const title=searchClue(h.title).query||h.title;
  const words=splitCase(h.title).replace(/\s+/g,' ').trim();
  const jp=localized(words);
  return [...new Set([title+' '+h.author,...(isAvatarName(words)?[]:[words]),...(jp?[jp.avatar+' '+jp.kind]:[]),title])];
}