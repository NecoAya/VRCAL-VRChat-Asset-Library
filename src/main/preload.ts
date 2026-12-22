import {contextBridge,ipcRenderer,webUtils} from 'electron';
import type {AppTheme,AppLanguage,LibraryAPI,LibraryEvent} from '../shared/contracts';
// Sandbox preloads cannot require arbitrary local modules. Keep this allowlist aligned with THEME_IDS.
const requestedTheme=process.argv.find(value=>value.startsWith('--vrc-theme='))?.slice('--vrc-theme='.length);
const initialTheme:AppTheme=['nasa','swiss','x','x-light'].includes(requestedTheme??'')?requestedTheme as AppTheme:'nasa';
const requestedLanguage=process.argv.find(value=>value.startsWith('--vrc-language='))?.slice('--vrc-language='.length);
const initialLanguage:AppLanguage=['zh-CN','ja','en'].includes(requestedLanguage??'')?requestedLanguage as AppLanguage:'zh-CN';
const invoke=(method:string,...args:unknown[])=>ipcRenderer.invoke(`library:${method}`,...args).catch(error=>{
  if(error instanceof Error)error.message=error.message.replace(/^Error invoking remote method 'library:[^']+': (?:Error: )?/,'');
  throw error;
});
const api:LibraryAPI={
 discoveryState:()=>invoke('discoveryState'),startDiscovery:request=>invoke('startDiscovery',request),prepareWebDiscovery:(provider,request)=>invoke('prepareWebDiscovery',provider,request),openWebDiscovery:(provider,request)=>invoke('openWebDiscovery',provider,request),webDiscoveryState:()=>invoke('webDiscoveryState'),setWebDiscoveryBounds:(token,bounds)=>invoke('setWebDiscoveryBounds',token,bounds),fillWebDiscovery:token=>invoke('fillWebDiscovery',token),collectWebDiscovery:token=>invoke('collectWebDiscovery',token),copyWebDiscoveryPrompt:token=>invoke('copyWebDiscoveryPrompt',token),applyWebDiscoveryReply:token=>invoke('applyWebDiscoveryReply',token),closeWebDiscovery:()=>invoke('closeWebDiscovery'),clearWebDiscoverySession:provider=>invoke('clearWebDiscoverySession',provider),startWebDiscovery:(request,reply)=>invoke('startWebDiscovery',request,reply),cancelDiscovery:()=>invoke('cancelDiscovery'),openDiscoveryProduct:url=>invoke('openDiscoveryProduct',url),openDiscoverySearch:platform=>invoke('openDiscoverySearch',platform),
 openModelPreview:id=>invoke('openModelPreview',id),
 aiState:()=>invoke('aiState'),configureAI:value=>invoke('configureAI',value),openAIHelp:provider=>invoke('openAIHelp',provider),aiQueueState:()=>invoke('aiQueueState'),retryAIClassification:id=>invoke('retryAIClassification',id),aiClassification:id=>invoke('aiClassification',id),classifyAsset:id=>invoke('classifyAsset',id),unityDiagnostics:id=>invoke('unityDiagnostics',id),diagnoseUnity:id=>invoke('diagnoseUnity',id),
 pluginDownloadState:()=>invoke('pluginDownloadState'),openPluginLink:(id,kind)=>invoke('openPluginLink',id,kind),installPublicPlugin:(id,projectId)=>invoke('installPublicPlugin',id,projectId),cancelPluginDownload:()=>invoke('cancelPluginDownload'),
 clearInbox:()=>invoke('clearInbox'),clearInboxAccount:platform=>invoke('clearInboxAccount',platform),
 inboxState:()=>invoke('inboxState'),configureInbox:settings=>invoke('configureInbox',settings),checkInbox:()=>invoke('checkInbox'),openInboxAccount:platform=>invoke('openInboxAccount',platform),markInbox:(id,action)=>invoke('markInbox',id,action),readInboxLink:(id,code)=>invoke('readInboxLink',id,code),
 startupStarInvite:()=>invoke('startupStarInvite'),dismissStarInvite:count=>invoke('dismissStarInvite',count),openStarProject:count=>invoke('openStarProject',count),
 baiduState:()=>invoke('baiduState'),openBaidu:path=>invoke('openBaidu',path),captureBaiduDirectory:()=>invoke('captureBaiduDirectory'),scanBaiduDirectory:action=>invoke('scanBaiduDirectory',action),cloudCatalog:query=>invoke('cloudCatalog',query),linkCloudEntry:(key,id)=>invoke('linkCloudEntry',key,id),forgetCloudDirectory:(account,path)=>invoke('forgetCloudDirectory',account,path),clearBaiduSession:()=>invoke('clearBaiduSession'),
 baiduDownloadsState:()=>invoke('baiduDownloadsState'),openBaiduDownloadVerification:()=>invoke('openBaiduDownloadVerification'),readBaiduShare:(text,code)=>invoke('readBaiduShare',text,code),openBaiduShareFolder:id=>invoke('openBaiduShareFolder',id),backBaiduShare:()=>invoke('backBaiduShare'),chooseBaiduDownloadDir:()=>invoke('chooseBaiduDownloadDir'),downloadBaiduFile:id=>invoke('downloadBaiduFile',id),downloadBaiduFiles:ids=>invoke('downloadBaiduFiles',ids),cancelBaiduDownloadBatch:()=>invoke('cancelBaiduDownloadBatch'),retryBaiduDownloadImport:id=>invoke('retryBaiduDownloadImport',id),setBaiduExtractionOptions:options=>invoke('setBaiduExtractionOptions',options),extractBaiduDownloads:(ids,recycle)=>invoke('extractBaiduDownloads',ids,recycle),retryBaiduExtractionImport:id=>invoke('retryBaiduExtractionImport',id),revealBaiduExtraction:id=>invoke('revealBaiduExtraction',id),controlBaiduDownload:(id,action)=>invoke('controlBaiduDownload',id,action),revealBaiduDownload:id=>invoke('revealBaiduDownload',id),
 openCommunityLink:id=>invoke('openCommunityLink',id),copyCommunityGroup:()=>invoke('copyCommunityGroup'),
 initialTheme,initialLanguage,
 attemptXianyu:(id:string)=>invoke('attemptXianyu',id),openImageSearch:(id:string)=>invoke('openImageSearch',id),setXianyuEnabled:(enabled:boolean)=>invoke('setXianyuEnabled',enabled),
 updateState:()=>invoke('updateState'),checkForUpdates:()=>invoke('checkForUpdates'),downloadUpdate:()=>invoke('downloadUpdate'),installUpdate:()=>invoke('installUpdate'),cancelUpdate:()=>invoke('cancelUpdate'),openUpdatePage:()=>invoke('openUpdatePage'),removeRoot:root=>invoke('removeRoot',root),removeRoots:roots=>invoke('removeRoots',roots),
 snapshot:()=>invoke('snapshot'),list:q=>invoke('list',q),get:id=>invoke('get',id),
 scan:()=>invoke('scan'),cancelScan:()=>invoke('cancelScan'),annotate:(ids,patch)=>invoke('annotate',ids,patch),
 chooseMaterials:()=>invoke('chooseMaterials'),addDroppedMaterials:files=>{if(!Array.isArray(files)||!files.length||files.length>100)return Promise.reject(new Error('每次请选择 1 至 100 个素材文件或文件夹。'));try{const paths=files.map(file=>webUtils.getPathForFile(file));if(paths.some(value=>!value))throw new Error('请从资源管理器拖入本机素材文件或文件夹。');return invoke('addMaterials',paths)}catch(error){return Promise.reject(error)}},
 reveal:(id,memberPath)=>invoke('reveal',id,memberPath),copyPath:(id,memberPath)=>invoke('copyPath',id,memberPath),openSource:id=>invoke('openSource',id),
 files:id=>invoke('files',id),setCover:id=>invoke('setCover',id),enrich:(ids,retry)=>invoke('enrich',ids,retry),
 pauseEnrichment:()=>invoke('pauseEnrichment'),resumeEnrichment:()=>invoke('resumeEnrichment'),
 setLinkedProduct:(id,url,add)=>invoke('setLinkedProduct',id,url,add),
 openLinkedProduct:(id,url)=>invoke('openLinkedProduct',id,url),
 linkSource:(id,url)=>invoke('linkSource',id,url),acceptCandidate:(id,url)=>invoke('acceptCandidate',id,url),
 undoSource:token=>invoke('undoSource',token),searchBooth:(id,query)=>invoke('searchBooth',id,query),
 boothState:()=>invoke('boothState'),openBooth:tab=>invoke('openBooth',tab),chooseBoothDownloadDir:()=>invoke('chooseBoothDownloadDir'),revealBoothDownload:id=>invoke('revealBoothDownload',id),cancelBoothDownload:id=>invoke('cancelBoothDownload',id),retryBoothImport:id=>invoke('retryBoothImport',id),clearBoothSession:()=>invoke('clearBoothSession'),
 previewSource:(id,url)=>invoke('previewSource',id,url),loadCandidateCovers:ids=>invoke('loadCandidateCovers',ids),
 rejectCandidate:(id,url)=>invoke('rejectCandidate',id,url),restoreRejectedCandidates:id=>invoke('restoreRejectedCandidates',id),
 setContextMenuPreferences:value=>invoke('setContextMenuPreferences',value),recycleAssets:(ids,scope)=>invoke('recycleAssets',ids,scope),
 hiddenAssets:query=>invoke('hiddenAssets',query),setHidden:(ids,hidden)=>invoke('setHidden',ids,hidden),forceRematch:ids=>invoke('forceRematch',ids),
 skipMatching:id=>invoke('skipMatching',id),restoreMatching:id=>invoke('restoreMatching',id),
 projectMaterials:(id,refresh)=>invoke('projectMaterials',id,refresh),projectProducts:(id,refresh)=>invoke('projectProducts',id,refresh),registerProjectProduct:(id,key)=>invoke('registerProjectProduct',id,key),
 projectFiles:(id,relative,offset)=>invoke('projectFiles',id,relative,offset),projectFileAction:(id,relative,action)=>invoke('projectFileAction',id,relative,action),
 importSources:id=>invoke('importSources',id),previewProjectImport:(asset,project,choice,options)=>invoke('previewProjectImport',asset,project,choice,options),executeProjectImport:token=>invoke('executeProjectImport',token),
 projectReadiness:id=>invoke('projectReadiness',id),reviewProjectImport:(id,patch)=>invoke('reviewProjectImport',id,patch),selectWorkbenchProject:id=>invoke('selectWorkbenchProject',id),
 addDroppedProject:files=>{if(!Array.isArray(files)||files.length!==1)return Promise.reject(new Error('每次请拖入一个 Unity 工程文件夹。'));try{const selected=webUtils.getPathForFile(files[0]);if(!selected)throw new Error('请从资源管理器拖入本机 Unity 工程文件夹。');return invoke('addProject',selected)}catch(error){return Promise.reject(error)}},
 projectImportLocation:(id,relative,action)=>invoke('projectImportLocation',id,relative,action),retryProjectMA:id=>invoke('retryProjectMA',id),updateProjectMAHelper:id=>invoke('updateProjectMAHelper',id),projectImportJobs:id=>invoke('projectImportJobs',id),findProjectImportLocations:id=>invoke('findProjectImportLocations',id),cancelProjectImport:id=>invoke('cancelProjectImport',id),openProjectEditor:id=>invoke('openProjectEditor',id),chooseProject:()=>invoke('chooseProject'),chooseUnityEditor:id=>invoke('chooseUnityEditor',id),
 listCollections:()=>invoke('listCollections'),saveCollection:input=>invoke('saveCollection',input),updateCollectionMembers:(id,ids,mode)=>invoke('updateCollectionMembers',id,ids,mode),deleteCollection:id=>invoke('deleteCollection',id),
 listTags:()=>invoke('listTags'),mergeTags:(names,target)=>invoke('mergeTags',names,target),setTagAliases:(name,aliases)=>invoke('setTagAliases',name,aliases),updateTags:(ids,add,remove)=>invoke('updateTags',ids,add,remove),setViewPreferences:preferences=>invoke('setViewPreferences',preferences),undoMetadata:()=>invoke('undoMetadata'),
 backup:()=>invoke('backup'),restore:()=>invoke('restore'),chooseRoot:()=>invoke('chooseRoot'),
 chooseBackupDir:()=>invoke('chooseBackupDir'),chooseDataDir:()=>invoke('chooseDataDir'),openNetworkUrl:url=>invoke('openNetworkUrl',url),setZoom:factor=>invoke('setZoom',factor),checkProxy:()=>invoke('checkProxy'),
 setConcurrency:value=>invoke('setConcurrency',value),
 setOnlineEnabled:enabled=>invoke('setOnlineEnabled',enabled),
 onEvent:listener=>{const fn=(_e:Electron.IpcRendererEvent,event:LibraryEvent)=>listener(event);ipcRenderer.on('library:event',fn);return()=>ipcRenderer.removeListener('library:event',fn)}
};
contextBridge.exposeInMainWorld('library',api);
