// Isolated Electron profile, synthetic key, networking off throughout.
const { _electron }=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {Store}=require('../dist/main/main/store');
const repo=path.resolve(__dirname,'..'),work=fs.mkdtempSync(path.resolve(repo,'../ui-matching-ai-'));
const profile=path.join(work,'data'),root=path.join(work,'samples');
fs.mkdirSync(root);
const db=new Store(profile,[root]);
db.saveSettings({language:'zh-CN',theme:'x',xThemeIntroduced:true,onlineEnabled:false});
db.close();
const env={...process.env,VRC_LIBRARY_DATA_DIR:profile,VRC_LIBRARY_ROOT:root,VRC_LIBRARY_NO_NETWORK:'1',VRC_LIBRARY_NO_AUTOSCAN:'1',VRC_LIBRARY_NO_RELAUNCH:'1',VRC_LIBRARY_TEST_HIDDEN:'1'};
const checks=[];
let app;
async function start(){
  app=await _electron.launch({executablePath:require('electron'),args:[repo],env});
  const page=await app.firstWindow();
  await page.locator('[data-nav="review"]').click();
  await page.getByRole('button',{name:'AI 增强匹配',exact:true}).click();
  const panel=page.locator('.review-page .ai-settings');
  await panel.waitFor();
  await page.waitForFunction(()=>!document.querySelector('.review-page .ai-actions .primary')?.disabled||
    document.querySelector('.review-page [aria-label="AI 增强匹配"]')?.checked);
  return {page,panel};
}
(async()=>{
  let {page,panel}=await start();
  const matching=panel.getByLabel('AI 增强匹配',{exact:true});
  const secret='synthetic-'+require('node:crypto').randomUUID();
  assert(!await matching.isChecked());
  checks.push('Matching has its own off-by-default switch');
  await panel.getByLabel('AI API 密钥',{exact:true}).fill(secret);
  await matching.check();
  assert(await panel.getByLabel('启用 AI 辅助',{exact:true}).isChecked());
  const save=panel.getByRole('button',{name:'保存 AI 设置',exact:true});
  assert(await save.isDisabled());
  await panel.getByLabel('同意 AI 数据说明',{exact:true}).check();
  await save.click();
  await page.waitForFunction(async()=>{const s=await window.library.aiState();return s.matchingEnabled&&s.keyConfigured});
  checks.push('Consent required, shared provider and encrypted key configured offline');
  await app.close();
  ({page,panel}=await start());
  assert(await panel.getByLabel('AI 增强匹配',{exact:true}).isChecked());
  assert.equal(await panel.getByLabel('AI API 密钥',{exact:true}).inputValue(),'');
  const state=await page.evaluate(()=>window.library.aiState());
  assert(!JSON.stringify(state).includes(secret));
  assert(!state.discoveryEnabled&&!state.diagnosticsEnabled&&!state.classificationEnabled);
  assert.equal(state.callsToday,0);
  checks.push('Reopen keeps only the requested scope, returns no key and makes no provider call');
  await panel.getByLabel('AI 增强匹配',{exact:true}).uncheck();
  await panel.getByLabel('同意 AI 数据说明',{exact:true}).check();
  await panel.getByRole('button',{name:'保存 AI 设置',exact:true}).click();
  await page.waitForFunction(async()=>{const s=await window.library.aiState();return !s.matchingEnabled&&s.keyConfigured});
  checks.push('Matching can be disabled without losing the key');
  fs.writeFileSync(path.join(work,'report.json'),JSON.stringify({ok:true,checks}));
  console.log('AI matching UI checks passed',checks.length);
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await app?.close()});
