import {t} from './i18n';
import React,{useState} from 'react';
import type {AssetRecord,LibraryAPI} from '../shared/contracts';
type Props={asset:AssetRecord;api:LibraryAPI;enabled:boolean;run:(action:()=>Promise<unknown>,message?:string)=>Promise<boolean>};

export function LinkedProducts({asset,api,enabled,run}:Props){
 const [value,setValue]=useState('');
 const items=asset.manual?.linkedProducts??[];
 const pending=asset.online.status==='matched'?[]:(asset.online.pendingProductIds??[]).filter(id=>!items.some(p=>p.url.endsWith('/'+id)));
 if(asset.kind==='unity-project')return null;
 return <details className="extra-products" open={items.length>0||pending.length>0||undefined}>
  <summary>{t("关联商品")}{items.length?' · '+items.length:''}</summary>
  {pending.map(id=>{
   const url='https://booth.pm/ja/items/'+id;
   return <div className="extra-product" key={id}><button type="button" className="text-button" disabled={!enabled} onClick={()=>run(()=>api.openLinkedProduct(asset.id,url))}>{t("编号待核对")} · BOOTH #{id}</button><button className="button small" type="button" onClick={()=>setValue(url)}>{t("填入")}</button></div>
  })}
  {items.map(item=><div key={item.url} className="extra-product">
   <button className="text-button" type="button" title={item.url} disabled={!enabled} onClick={()=>run(()=>api.openLinkedProduct(asset.id,item.url))}>{[item.author,item.title].filter(Boolean).join(' · ')}</button>
   <button className="text-button" type="button" aria-label={'移除关联 '+item.title} onClick={()=>run(()=>api.setLinkedProduct(asset.id,item.url,false),'已移除此关联')}>{t("移除")}</button>
  </div>)}
  <div className="extra-product"><input aria-label="添加关联商品链接" placeholder={t("BOOTH 或闲鱼商品网址")} maxLength={2048} value={value} onChange={e=>setValue(e.target.value)}/>
   <button type="button" className="button small" disabled={!value.trim()} onClick={async()=>{if(await run(()=>api.setLinkedProduct(asset.id,value.trim(),true),'已加入关联商品'))setValue('')}}>{t("添加")}</button>
  </div>
 </details>
}
export function LinkChoice({asset,api,run,url}:Props&{url:string}){
 let key:string;
 try{key=new URL(url).pathname.match(/\/items\/(\d+)/)?.[1]??''}catch{return null}
 if(!key)return null;
 if(!/^(?:https:\/\/)(?:[a-z0-9-]+\.)*booth\.pm\//i.test(url))return null;
 const added=asset.manual?.linkedProducts?.some(p=>p.url==='https://booth.pm/ja/items/'+key);
 return <button className="button small" type="button" disabled={added} title={t('保留主商品和封面')} data-review-action="link-extra" onClick={()=>run(()=>api.setLinkedProduct(asset.id,url,true),'已加入关联商品，原来的主商品和封面不变')}>{added?t('已关联'):t('加入关联商品')}</button>
}