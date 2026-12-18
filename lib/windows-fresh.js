// Fresh Windows launch: archive legacy file references, never copy/delete Blob bytes.
// This runs before every Workspace/Feed/Preview operation; writes persist the archive.
export function windowsFreshEnabled(env=process.env) {
  return env.WINDOWS_MEDIA_FRESH==='1';
}
const oldFile = a => a.storage!=='windows' &&
  (typeof a.mime==='string' && /^(image|video)\//.test(a.mime) ||
    typeof a.path==='string' && a.path.startsWith('media/'));
export function prepareWindowsWorkspace(workspace, enabled=windowsFreshEnabled()) {
  if (!enabled) return workspace;
  const data=structuredClone(workspace);
  const old=(data.assets||[]).filter(oldFile);
  if(!old.length)return data;
  const excluded=new Set(old.map(a=>a.id));
  const archived=data.legacyMedia||{assets:[],playlists:[]};
  const archiveIds=new Set(archived.assets.map(a=>a.id));
  for(const asset of old)if(!archiveIds.has(asset.id))archived.assets.push(asset);
  data.assets=data.assets.filter(a=>!excluded.has(a.id));
  data.playlists=(data.playlists||[]).map(p=>{
    const items=(p.items||[]).filter(i=>!excluded.has(i.asset));
    const display=p.display?{...p.display}:undefined;
    let changed=items.length!==(p.items||[]).length;
    if(display)for(const key of ['side','bottom','logo']){
      if(excluded.has(display[key])){delete display[key];changed=true}
    }
    if(!changed)return p;
    if(!archived.playlists.some(previous=>previous.id===p.id))archived.playlists.push(structuredClone(p));
    return {...p,items,...(display?{display}:{})};
  });
  data.legacyMedia=archived;
  return data;
}
export function visibleWorkspace(data) {
  const {legacyMedia,...active}=data;
  return active;
}
