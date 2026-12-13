import type {InboxPlatform} from '../shared/link-inbox';
import type {InboxReadResult} from './link-inbox-monitor';

/**
 * Known login routes are sufficient for diagnostics, never proof of a purchase.
 * This URL-only fallback never supplies observations. Actual bounded DOM capture
 * lives in link-inbox-reader/link-inbox-dom and must prove its own account/scope.
 */
export function inboxAccountStatus(platform:InboxPlatform,urls:string[],mode:'foreground'|'background'):InboxReadResult {
 const result=(state:InboxReadResult['state'],message:string):InboxReadResult=>({state,message,observations:[]});
 const parsed=urls.slice(0,20).flatMap(raw=>{try{const url=new URL(raw);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port?[url]:[]}catch{return []}});
 const login=parsed.some(u=>platform==='booth'
  ?u.hostname==='accounts.booth.pm'&&/^\/users\/sign_in(?:\/|$)/.test(u.pathname)||u.hostname==='accounts.pixiv.net'&&/^\/login(?:\/|$)/.test(u.pathname)
  :u.hostname==='login.taobao.com');
 if(login)return result('login','请先登录，再打开聊天或已购页面。');
 if(mode==='background')return result('unsupported','后台没有找到可读取的页面。请打开聊天或已购页面，再点检查新链接。');
 const target=parsed.some(u=>platform==='booth'?u.hostname==='accounts.booth.pm'&&/^\/(?:library|orders)(?:\/|$)/.test(u.pathname):u.hostname==='www.goofish.com'&&u.pathname==='/im');
 return target?result('unsupported','页面已打开，还没找到消息或订单列表。等页面加载完再检查。'):result('paused','请点「登录 / 查看账号」，打开聊天或已购页面。');
}
