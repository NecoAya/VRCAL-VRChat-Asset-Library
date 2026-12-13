// Exercise the actual Electron UI against an isolated, offline library.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {_electron}=require('playwright'),{Store}=require('../dist/main/main/store');
const repo=path.resolve(__dirname,'..'),run=fs.mkdtempSync(path.resolve(repo,'../ui-finder-'));
const profile=path.join(run,'Library'),root=path.join(run,'素材'),checks=[],errors=[];
fs.mkdirSync(root);
const store=new Store(profile,[root]);
store.saveSettings({theme:'x',language:'zh-CN',onlineEnabled:false,xThemeIntroduced:true});
const assets=[];
fs.mkdirSync(path.join(profile,'cache'),{recursive:true});
fs.copyFileSync(path.join(repo,'assets/library.png'),path.join(profile,'cache','fixture.png'));
for(const [name,kind,avatars,tags] of [
  ['冬日礼裙','archive',['Airi'],['冬装','长袖']],
  ['月光礼裙','archive',['Airi','Shinano'],['礼服','银色']],
  ['礼裙 试用','archive',['Shinano'],[]],
  ['礼裙 旧版','archive',['Airi'],[]],
  ['夏日礼裙','unitypackage',['Airi'],['夏装']],
  ['丝带','file',['Shinano'],[]],
]){
  const file=name+({archive:'.zip',unitypackage:'.unitypackage',file:'.fbx'})[kind],source=path.join(root,file);
  fs.writeFileSync(source,'VRCAL fixture '+file);
  const asset=store.upsertScan({path:source,name:file,kind,group:'衣柜',size:fs.statSync(source).size,mtimeMs:Date.now(),localCategory:'服装',localAvatars:avatars,localEvidence:avatars.map(avatar=>({avatar,basis:'archive-entry',files:[avatar+'.fbx']})),hintUrls:[]});
  store.updateManual([asset.id],{title:name,tags,notes:name==='月光礼裙'?'配白色发饰':''});
  store.updateOnline(asset.id,{status:'matched',author:'示例衣装店',...(name==='夏日礼裙'?{coverFile:'fixture.png'}:{}),avatars:['Airi','Shinano']});
  assets.push(asset);
}
store.close();
const hashes=()=>assets.map(a=>crypto.createHash('sha256').update(fs.readFileSync(a.path)).digest('hex'));
const before=hashes();
let app,page;
async function launch(){
  const packaged=process.env.VRC_FINDER_EXE;
  app=await _electron.launch({executablePath:packaged||require('electron'),args:packaged?[]:[repo],
    env:{...process.env,VRC_LIBRARY_DATA_DIR:profile,VRC_LIBRARY_ROOT:root,VRC_LIBRARY_NO_NETWORK:'1',VRC_LIBRARY_NO_AUTOSCAN:'1',VRC_LIBRARY_NO_RELAUNCH:'1',VRC_LIBRARY_TEST_HIDDEN:'1',VRC_LIBRARY_NO_EDITOR_LAUNCH:'1'}});
  page=await app.firstWindow();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  await page.locator('[data-nav="materials"]').waitFor();
  await resize(1440,900);
  await count(6);
}
const resize=(w,h)=>app.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/renderer/index.html')).setSize(w,h),[w,h]);
const count=n=>page.waitForFunction(n=>document.querySelectorAll('.asset-card').length===n&&!document.querySelector('.asset-grid[aria-busy=true]'),n);
const button=name=>page.getByRole('button',{name,exact:true});
const sheet=()=>page.locator('.finder-sheet');
const shot=async name=>{
  await page.mouse.move(4,4);
  await app.evaluate(async({BrowserWindow},file)=>{
    const w=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/renderer/index.html'));
    await w.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});
    await new Promise(resolve=>setTimeout(resolve,180));
    process.mainModule.require('node:fs').writeFileSync(file,(await w.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
  },path.join(run,name+'.png'));
};
async function openSmart(){
  if(!await button('打开集合 最近的礼裙').isVisible())await page.locator('.navigation-collections>summary').click();
  await button('打开集合 最近的礼裙').click();await count(2);
}
(async()=>{
  console.log('Testing in',run);
  await launch();
  await page.locator('[data-asset-search]').fill('词 '.repeat(101));
  await page.getByText(/搜索词过多/).first().waitFor();
  assert.equal(await page.locator('.asset-card').count(),0);
  await page.locator('[data-asset-search]').fill('礼裙');await count(5);
  checks.push('An invalid query clears stale results and the next valid search recovers');
  await button('更多筛选').click();await button('近 7 天入库').click();
  await sheet().getByLabel('文件类型').selectOption('archive');
  await sheet().getByLabel('排除关键词').fill('旧版 试用');
  await count(2);await button('查看 2 项').waitFor();await shot('filters');
  await button('查看 2 项').click();await sheet().waitFor({state:'hidden'});
  assert.equal(await page.locator('.finder-chips button').count(),4);
  checks.push('Search, local rolling date, kind and exclusions combine before paging');
  await button('保存当前筛选').click();await page.getByLabel('集合名称',{exact:true}).fill('最近的礼裙');await button('保存').click();
  await page.locator('.management-modal').waitFor({state:'hidden'});
  for(const i of [0,1])await page.locator('[data-asset-id="'+assets[i].id+'"] .card-select input').check();
  await button('对比素材').click();await sheet().waitFor();
  assert.equal(await sheet().locator('thead h3').count(),2);
  assert((await sheet().innerText()).includes('配白色发饰'));
  await shot('compare-all');
  const rows=await sheet().locator('tbody tr').count();
  await sheet().getByLabel('只看不同项').check();
  assert(await sheet().locator('tbody tr').count()<rows);
  assert((await sheet().locator('tbody tr').filter({hasText:'本地适配'}).innerText()).includes('Shinano'));
  await shot('compare');await page.keyboard.press('Escape');await sheet().waitFor({state:'hidden'});
  assert.equal(await page.locator('.asset-card.selected').count(),2);
  assert(await button('对比素材').evaluate(node=>node===document.activeElement));
  checks.push('Two cards compare, identical fields collapse, Escape restores keyboard focus and selection');
  await button('对比素材').click();await sheet().getByRole('button',{name:'查看详情',exact:true}).first().click();
  await sheet().waitFor({state:'hidden'});await page.locator('.asset-card.focused').waitFor();
  await button('移除筛选 排除 · 旧版 试用').click();await count(4);
  await button('全部清除').click();await count(6);
  await openSmart();await button('全部清除').click();await count(6);await openSmart();
  checks.push('Details open from comparison and smart filters can be temporarily removed and reopened');
  await page.keyboard.press('F1');await sheet().locator('article').waitFor();
  await sheet().locator('input[type=search]').fill('解压 材质');
  await sheet().locator('nav button').filter({hasText:'两个 ZIP'}).click();
  assert((await sheet().locator('article').innerText()).includes('解压所选并入库'));
  await shot('guide');await page.keyboard.press('Escape');await sheet().waitFor({state:'hidden'});
  await button('使用指南').click();await button('关闭指南').click();await count(2);
  checks.push('F1 and help button open a searchable offline guide and preserve the gallery');
  await button('更多筛选').click();
  await page.getByLabel('收录开始日期',{exact:true}).fill('2026-04-02');
  await page.getByLabel('收录结束日期',{exact:true}).fill('2026-04-01');
  await sheet().getByRole('alert').waitFor();assert(await sheet().locator('footer .primary').isDisabled());
  await button('清除更多筛选').click();await count(5);
  await button('无标签').click();await count(2);await button('查看 2 项').click();
  checks.push('Reversed dates prompt correction and untagged shortcut combines with text');
  await button('全部清除').click();await count(6);
  await button('更多筛选').click();
  await button('尚无封面').click();await button('查看 5 项').click();await count(5);
  await button('全部清除').click();await count(6);
  await page.evaluate(()=>document.querySelector('.gallery-scroll').focus());
  const selectedBoxes=page.locator('.asset-card.selected .card-select input');
  while(await selectedBoxes.count())await selectedBoxes.first().uncheck();
  for(const i of [0,1,2,4])await page.locator('[data-asset-id="'+assets[i].id+'"] .card-select input').check();
  await button('对比素材').click();await sheet().waitFor();
  assert.equal(await sheet().locator('thead h3').count(),4);
  assert(await sheet().locator('.compare-cover img').evaluate(async img=>{await img.decode();return img.naturalWidth>0}));
  await page.keyboard.press('Escape');await sheet().waitFor({state:'hidden'});
  checks.push('Missing cover filter and four-column comparison use the real cover cache');
  await resize(980,800);await page.evaluate(()=>window.library.setZoom(2));
  await page.locator('.navigation-toggle').waitFor();
  for(const theme of ['x','x-light','swiss','nasa']){
    await page.evaluate(theme=>window.library.setViewPreferences({theme}),theme);
    await page.waitForFunction(theme=>document.documentElement.dataset.theme===theme,theme);
    await button('更多筛选').click();await sheet().waitFor();
    assert(await sheet().evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().bottom<=innerHeight));
    await button('关闭筛选').click();
  }
  await page.keyboard.press('F1');await sheet().waitFor();
  assert(await sheet().evaluate(e=>e.scrollWidth<=e.clientWidth+1));await page.keyboard.press('Escape');
  await page.evaluate(()=>window.library.setZoom(1));
  checks.push('Four themes at 980px and 200% zoom keep controls in the dialog');
  await app.close();app=null;await launch();await openSmart();
  assert.deepEqual(hashes(),before);assert.deepEqual(errors,[]);
  checks.push('Reopening retains saved filters. Original file hashes are unchanged');
  await app.close();app=null;
  fs.writeFileSync(path.join(run,'report.json'),JSON.stringify({ok:true,checks,sourceHashesUnchanged:true,errors},null,2));
  console.log(JSON.stringify({ok:true,run,checks:checks.length}));
})().catch(async e=>{console.error(e);if(app){await shot('failure').catch(()=>{});await app.close()}process.exitCode=1});
