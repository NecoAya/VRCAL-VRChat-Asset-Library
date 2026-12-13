import type {AssetKind, AssetQuery} from './contracts';

export const MATERIAL_KINDS = ['archive','unitypackage','folder','file'] as const;
export const RECENT_DAYS = [1,7,30] as const;
export function isMaterialKind(value: unknown): value is Exclude<AssetKind,'unity-project'> {
  return MATERIAL_KINDS.some(kind=>kind===value);
}
export function isRecentRange(value: unknown): value is 1|7|30 {
  return RECENT_DAYS.some(days=>days===value);
}

// Date inputs describe local calendar days. Older smart views serialized those
// inputs as UTC midnight. Preserve the day the user picked on the calendar.
export function savedDate(value: unknown): string | undefined {
  if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))return;
  return /^\d{4}-\d{2}-\d{2}(?:T00:00:00\.000Z)?$/.test(value)
    ? value.slice(0,10) : new Date(value).toISOString();
}
export function dateBound(value: string|undefined, end: boolean): string|undefined {
  if(!value)return;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value+(end?'T23:59:59.999':'T00:00:00.000') : value);
  if(Number.isFinite(date.getTime()))return date.toISOString();
}
export function calendarRange(query: AssetQuery, now = new Date()) {
  let after=dateBound(query.addedAfter,false);
  let before=dateBound(query.addedBefore,true);
  if(isRecentRange(query.addedWithinDays)){
    const start=new Date(now), end=new Date(now);
    start.setDate(start.getDate()+1-query.addedWithinDays);
    start.setHours(0,0,0,0);
    end.setHours(23,59,59,999);
    if(!after||start.toISOString()>after)after=start.toISOString();
    if(!before||end.toISOString()<before)before=end.toISOString();
  }
  return {after,before};
}
