import { activeRule } from './presentation.js';
export const DEFAULT_IMAGE_SECONDS=10;
export const MAX_PLAYLIST_ITEMS=500;
export const validSeconds=n=>Number.isInteger(n)&&n>=1&&n<=3600;
// Null means automatic. Videos finish naturally; still media use a finite default.
export const validDuration=n=>n===null||validSeconds(n);
export function playbackSeconds(item){
  if(item.seconds===null&&typeof item.mime==='string'&&item.mime.startsWith('video/'))return null;
  return validSeconds(item.seconds)?item.seconds:DEFAULT_IMAGE_SECONDS;
}
export function playlistActive(playlist,at=new Date()){
  return !!playlist&&(!playlist.validity||activeRule(playlist.validity,at));
}
export function playlistTiming(items,assets){
  const byId=new Map(assets.map(a=>[a.id,a]));
  let seconds=0,fullVideos=0;
  for(const item of items){const n=playbackSeconds({...item,mime:byId.get(item.asset)?.mime});if(n===null)fullVideos++;else seconds+=n;}
  return {seconds,fullVideos};
}
