import {Fragment,useState} from 'react';
import {Sheet} from './library-finder';
import {t,useLanguage} from './i18n';
import zh from '../../docs/USER_GUIDE.md?raw';
import en from '../../docs/QUICK_START.en.md?raw';
import ja from '../../docs/QUICK_START.ja.md?raw';

// Only the three bundled manuals are read. Render text, never arbitrary HTML.
const fold=(s:string)=>s.normalize('NFKC').toLowerCase().replaceAll('**','');
function topics(doc:string){
  return doc.split(/^## /m).slice(1).map(section=>{
    const [title,...lines]=section.trim().split(/\r?\n/);
    return {title,lines:lines.filter(line=>line.trim()),text:fold(section)};
  });
}
const manuals={'zh-CN':topics(zh),en:topics(en),ja:topics(ja)};
function lineText(line:string){
  return line.replace(/^- /,'• ').split('**').map((text,i)=>i%2?<strong key={i}>{text}</strong>:<Fragment key={i}>{text}</Fragment>);
}

export function UserGuide({close}:{close:()=>void}){
  const language=useLanguage();
  const [search,setSearch]=useState(''),[selected,select]=useState('');
  const words=fold(search).trim().split(/\s+/);
  const results=manuals[language].filter(topic=>words.every(word=>topic.text.includes(word)));
  const topic=results.find(item=>item.title===selected)??results[0];
  return <Sheet title={t('使用指南')} close={close} guide>
    <div className="guide-search"><input type="search" value={search} onChange={e=>{setSearch(e.target.value);select('')}}
      aria-label={t('使用指南与快捷键')} placeholder={t('搜索用法，例如 封面、备份、试穿')}/>
      <span role="status">{t('找到 {count} 个主题',{count:results.length})}</span></div>
    {topic?<div className="guide-content">
      <nav>{results.map(item=><button key={item.title} aria-current={item===topic?'true':undefined}
        onClick={()=>select(item.title)}>{item.title}</button>)}</nav>
      <article tabIndex={0} key={topic.title}><h3>{topic.title}</h3>
        {topic.lines.map((line,i)=><p key={i}>{lineText(line)}</p>)}</article>
    </div>:<p className="guide-empty">{t('试试更短的词，或清空搜索查看全部。')}</p>}
  </Sheet>;
}
