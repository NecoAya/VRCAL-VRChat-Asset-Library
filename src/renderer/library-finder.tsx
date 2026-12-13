import {useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {displayCategory,displayTags,displayTitle,type LibraryAPI,type AssetKind,type AssetRecord,type TagSummary} from '../shared/contracts';
import {MATERIAL_KINDS, RECENT_DAYS} from '../shared/library-filter';
import {emptyAdvanced,emptyFilters,type WorkspaceState} from './workspace';
import {t,useLanguage,localeName} from './i18n';

type Change=(patch:Partial<WorkspaceState>)=>void;
type FilterProps={state:WorkspaceState;change:Change;statuses:Record<string,string>};
const kindName=(kind:AssetKind)=>t(({archive:'压缩包',folder:'素材文件夹',unitypackage:'Unity 素材包',file:'文件','unity-project':'Unity 工程'})[kind]);
const rangeName=(days:number)=>days===1?t('今天入库'):t('近 {days} 天入库',{days});
const statusName=(key:string,labels:Record<string,string>)=>t(labels[key]??({missing:'文件缺失',制作中:'工程制作中',已完成:'工程已完成'} as Record<string,string>)[key]??key);

export function FilterChips({state:s,change,statuses}:FilterProps){
  useLanguage();
  const chips:[string,Partial<WorkspaceState>][]=[];
  if(s.category)chips.push([t(s.category),{category:''}]);
  if(s.group)chips.push([t('分组 · {value}',{value:s.group}),{group:''}]);
  if(s.avatar)chips.push([t('适配 · {value}',{value:s.avatar}),{avatar:''}]);
  if(s.kind)chips.push([kindName(s.kind),{kind:undefined}]);
  if(s.addedWithinDays)chips.push([rangeName(s.addedWithinDays),{addedWithinDays:undefined}]);
  if(s.exclude)chips.push([t('排除 · {value}',{value:s.exclude}),{exclude:''}]);
  if(s.tag)chips.push([t('标签 · {value}',{value:s.tag}),{tag:''}]);
  if(s.author)chips.push([t('作者 · {value}',{value:s.author}),{author:''}]);
  if(s.status)chips.push([statusName(s.status,statuses),{status:''}]);
  if(s.hasCover!==undefined)chips.push([s.hasCover?t('已有封面'):t('尚无封面'),{hasCover:undefined}]);
  if(s.untagged)chips.push([t('无标签'),{untagged:false}]);
  if(s.favoriteOnly)chips.push([t('我的收藏'),{favoriteOnly:false}]);
  if(s.addedAfter||s.addedBefore)chips.push([[s.addedAfter||'…',s.addedBefore||'…'].join(' – '),{addedAfter:'',addedBefore:''}]);
  if(!chips.length)return null;
  return <div className="finder-chips" role="group" aria-label={t('当前筛选')}>
    <button className="finder-reset" onClick={()=>change(emptyFilters)}>{t('全部清除')}</button>
    {chips.map(([name,patch])=><button key={Object.keys(patch)[0]} aria-label={t('移除筛选 {name}',{name})}
      title={name} onClick={()=>change(patch)}><span>{name}</span><b aria-hidden="true">×</b></button>)}
  </div>;
}

export function Sheet({title,close,children,wide=false,guide=false}:{title:string;close:()=>void;children:ReactNode;wide?:boolean;guide?:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const node=ref.current!, previous=document.activeElement;
    node.showModal();
    node.querySelector<HTMLInputElement>('input[type=search]')?.focus();
    return ()=>{node.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})};
  },[]);
  return createPortal(<dialog ref={ref} className={'finder-sheet'+(wide?' compare-sheet':guide?' guide-sheet':'')}
    role="dialog" aria-modal="true" aria-label={title} onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <header><h2>{title}</h2><button className="icon-button" aria-label={guide?t('关闭指南'):wide?t('关闭对比'):t('关闭筛选')} onClick={close}>×</button></header>
    {children}
  </dialog>,document.body);
}

export function FinderPanel({state:s,change,statuses,tags,total,loading,close}:FilterProps&{
  tags:TagSummary[];total:number;loading:boolean;close:()=>void
}){
  useLanguage();
  const invalid=!!(s.addedAfter&&s.addedBefore&&s.addedBefore<s.addedAfter);
  return <Sheet title={t('更多筛选')} close={close}>
    <div className="finder-form">
      <div className="finder-shortcuts">
        {RECENT_DAYS.map(days=><button key={days} className="button small" aria-pressed={s.addedWithinDays===days}
          onClick={()=>change({addedWithinDays:s.addedWithinDays===days?undefined:days,addedAfter:'',addedBefore:''})}>{rangeName(days)}</button>)}
        <button className="button small" aria-pressed={s.hasCover===false} onClick={()=>change({hasCover:s.hasCover===false?undefined:false})}>{t('尚无封面')}</button>
        <button className="button small" aria-pressed={s.untagged} onClick={()=>change({untagged:!s.untagged,tag:''})}>{t('无标签')}</button>
      </div>
      <div className="finder-fields">
        {s.view!=='projects'&&<label>{t('文件类型')}<select value={s.kind??''} onChange={e=>change({kind:MATERIAL_KINDS.find(k=>k===e.target.value)})}>
          <option value="">{t('全部类型')}</option>{MATERIAL_KINDS.map(kind=><option key={kind} value={kind}>{kindName(kind)}</option>)}</select></label>}
        <label>{t('排除关键词')}<input maxLength={500} placeholder={t('用空格隔开，例如 试用 旧版')} value={s.exclude} onChange={e=>change({exclude:e.target.value})}/></label>
        <label>{t('标签')}<select aria-label={t('按标签筛选')} value={s.tag} onChange={e=>change({tag:e.target.value,untagged:false})}>
          <option value="">{t('全部标签')}</option>{tags.map(tag=><option value={tag.name} key={tag.name}>{tag.name} · {tag.count}</option>)}</select></label>
        <label>{t('作者')}<input aria-label={t('按作者筛选')} maxLength={500} value={s.author} onChange={e=>change({author:e.target.value})} placeholder={t('商品作者或店铺')}/></label>
        <label>{t('状态')}<select aria-label={t('按匹配状态筛选')} disabled={s.collection==='review'} value={s.collection==='review'?'review':s.status} onChange={e=>change({status:e.target.value})}>
          <option value="">{t('全部状态')}</option>{[...Object.keys(statuses),'missing','制作中','已完成'].map(key=><option key={key} value={key}>{statusName(key,statuses)}</option>)}</select></label>
        <label>{t('封面')}<select aria-label={t('按封面筛选')} value={s.hasCover===undefined?'':String(s.hasCover)} onChange={e=>change({hasCover:e.target.value===''?undefined:e.target.value==='true'})}>
          <option value="">{t('全部')}</option><option value="true">{t('已有封面')}</option><option value="false">{t('尚无封面')}</option></select></label>
        <label>{t('收录日期从')}<input type="date" aria-label={t('收录开始日期')} value={s.addedAfter} onChange={e=>change({addedWithinDays:undefined,addedAfter:e.target.value})}/></label>
        <label>{t('收录日期到')}<input type="date" aria-label={t('收录结束日期')} value={s.addedBefore} onChange={e=>change({addedWithinDays:undefined,addedBefore:e.target.value})}/></label>
      </div>
      {invalid&&<p role="alert">{t('结束日期要和开始日期相同或更晚。')}</p>}
    </div>
    <footer><button className="text-button" onClick={()=>change(emptyAdvanced)}>{t('清除更多筛选')}</button>
      <button className="button primary" disabled={invalid} onClick={close}>{loading?t('正在筛选…'):t('查看 {count} 项',{count:total})}</button></footer>
  </Sheet>;
}

export function CompareSheet({assets,api,cover,open,close}:{
  assets:AssetRecord[];api:LibraryAPI;cover:(asset:AssetRecord)=>ReactNode;
  open:(asset:AssetRecord)=>void;close:()=>void
}){
  useLanguage();
  const [differences,setDifferences]=useState(false),[error,setError]=useState('');
  const act=async(action:()=>Promise<void>)=>{
    setError('');
    try {await action()} catch(e){setError(e instanceof Error?e.message:t('操作未完成，请稍后重试'))}
  };
  const list=(values:string[])=>[...new Set(values)].sort().join(' · ');
  const rows:[string,(a:AssetRecord)=>string][]=[
    [t('本地适配'),a=>list([...a.localAvatars,...(a.manual.avatars??[])])],
    [t('商品页列出的角色'),a=>list(a.online.avatars??[])],
    [t('作者'),a=>a.online.author??''],
    [t('分类'),a=>t(displayCategory(a))],
    [t('标签'),a=>list(displayTags(a))],
    [t('备注'),a=>a.manual.notes??''],
    [t('文件类型'),a=>kindName(a.kind)],
    [t('收录时间'),a=>new Date(a.createdAt).toLocaleDateString(localeName())],
    [t('本地文件'),a=>(a.members?.length?a.members:[a]).map(m=>m.name).join('\n')],
    [t('所在位置'),a=>a.path]
  ];
  return <Sheet title={t('对比素材')} close={close} wide>
    <div className="compare-toolbar">
      <label><input type="checkbox" checked={differences} onChange={e=>setDifferences(e.target.checked)}/>{t('只看不同项')}</label>
      {error&&<span role="alert">{error}</span>}
    </div>
    <div className="compare-scroll" tabIndex={0}>
      <table style={{minWidth:108+assets.length*186}}><thead><tr>
        <th aria-label={t('封面')}/>
        {assets.map(a=><td key={a.id}><div className="compare-cover">{cover(a)}</div></td>)}
      </tr><tr className="compare-titles">
        <th aria-label={t('素材信息')}/>
        {assets.map(a=><th scope="col" key={a.id}><h3 title={displayTitle(a)}>{displayTitle(a)}</h3></th>)}
      </tr><tr>
        <th/>
        {assets.map(a=><td key={a.id}>
          <div className="compare-actions">
            <button className="button small" onClick={()=>open(a)}>{t('查看详情')}</button>
            {a.missing?<span>{t('文件缺失')}</span>:a.storage?.kind!=='cloud'&&<>
              {a.kind!=='unity-project'&&<button className="button small" onClick={()=>void act(()=>api.openModelPreview(a.id))}>{t('3D 预览')}</button>}
              <button className="text-button" onClick={()=>void act(()=>api.reveal(a.id))}>{t('打开所在文件夹')}</button>
            </>}
          </div>
        </td>)}
      </tr></thead><tbody>{rows.map(([name,get])=>{
        const values=assets.map(get);
        if(differences&&new Set(values).size===1)return null;
        return <tr key={name}><th scope="row">{name}</th>{values.map((v,i)=><td key={assets[i].id}>{v||'—'}</td>)}</tr>
      })}</tbody></table>
    </div>
  </Sheet>;
}
