import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import type {FileListing,PackageEvidence} from '../shared/contracts';
import {validateArchiveSource} from './archive-path';
import {PackageInspector} from './package-evidence';

/** Compute an exact local copy key only for ordinary, bounded, readable packages. */
export async function inspectFile(source:string,size:number,listing:FileListing|undefined,roots:string[],signal?:AbortSignal,inspector=new PackageInspector()):Promise<PackageEvidence>{
  if(listing?.projectBackup)return {products:[],projectBackup:true};
  inspector.noteName(path.basename(source));
  if(listing)inspector.add(listing);
  const result=inspector.result();
  if(!listing?.entries.length||size<=0||size>128*1024*1024||signal?.aborted)return result;
  try{
    const real=await validateArchiveSource(source,roots);
    const hash=createHash('sha256');
    let read=0;
    for await(const bytes of fs.createReadStream(real,{signal,end:size})){
      read+=bytes.length;hash.update(bytes);
    }
    if(read===size)result.fingerprint=hash.digest('hex');
  }catch{/* An unavailable copy key never prevents browsing. */}
  return result;
}
