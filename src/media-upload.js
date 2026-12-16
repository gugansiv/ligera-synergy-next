import { types } from '../lib/model.js';
import './media-upload.css';
import { uploadFailure, retryUploadAuthorization } from '../lib/upload-recovery.js';

const MAX_BYTES = 250 * 1024 * 1024;
const MAX_FILES = 10;
export function mediaIssue(file) {
  if (!Object.hasOwn(types,file.type)) return 'Unsupported file type.';
  if (!file.size) return 'This file is empty.';
  if (file.size > MAX_BYTES) return 'File exceeds 250 MB.';
  return '';
}
export function formatBytes(n) {
  return n >= 1048576 ? (n/1048576).toFixed(1)+' MB' : n >= 1024 ? (n/1024).toFixed(1)+' KB' : n+' B';
}
export function mediaUpload({dialog,modal,body,transfer,commit,onDone,isCurrent,setWorking,scope}) {
  dialog('Upload media', '<section class="mu"><p class="mu-intro">Add images and videos to your media library.</p><div class="mu-drop"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4"/></svg><strong>Drag &amp; drop your files here</strong><span>or select files from your device</span><button type="button" data-choose>Browse files</button><input type="file" multiple hidden data-files></div><p class="mu-help">JPG, PNG, GIF, WebP, AVIF, MP4, WebM · Up to 250 MB each · 10 files per batch</p><div class="mu-queue" data-queue></div><div class="mu-total" hidden data-total><div><strong data-count></strong><span data-percent></span></div><progress max="100" value="0" data-progress aria-label="Total upload progress"></progress><p data-summary role="status" aria-live="polite"></p></div><div class="mu-footer"><span data-scope></span><button type="button" data-start disabled>Upload files</button></div></section>');
  const root=body.querySelector('.mu'), q=s=>root.querySelector(s), input=q('[data-files]'), drop=q('.mu-drop');
  const close=modal.querySelector('.modalhead button'), queue=q('[data-queue]'), start=q('[data-start]'), summary=q('[data-summary]');
  input.accept=Object.keys(types).join(',');
  q('[data-scope]').textContent=scope;
  let rows=[], running=false, disposed=false;
  const message=s=>{summary.textContent=s;};
  function dispose(){disposed=true;for(const r of rows)if(r.url)URL.revokeObjectURL(r.url);modal.removeEventListener('cancel',cancel);modal.removeEventListener('close',dispose);}
  function cancel(e){if(running)e.preventDefault();}
  modal.addEventListener('cancel',cancel);
  modal.addEventListener('close',dispose,{once:true});
  function update(){
    if(disposed)return;
    const done=rows.filter(r=>r.phase==='done').length, failed=rows.filter(r=>r.phase==='failed').length;
    const total=rows.reduce((n,r)=>n+r.file.size,0);
    const sent=rows.reduce((n,r)=>n+r.file.size*r.percent/100,0);
    const percent=total?Math.floor(sent/total*100):0;
    q('[data-total]').hidden=!rows.length;
    q('[data-count]').textContent=done+' of '+rows.length+' added';
    q('[data-percent]').textContent=percent+'% transferred';
    q('[data-progress]').value=percent;
    start.disabled=running||!rows.some(r=>r.phase==='ready'||r.phase==='failed');
    const ready=rows.filter(r=>r.phase==='ready').length;
    start.textContent=running?'Uploading…':failed?(ready?'Upload / retry files':'Retry failed files'):ready===1?'Upload 1 file':ready?'Upload '+ready+' files':'Upload files';
    if(done===rows.length&&done>0)start.textContent='All files uploaded';
    q('[data-choose]').disabled=running;
    for(const r of rows){r.remove.disabled=running;r.status.textContent=r.label;r.progress.value=r.percent;r.item.dataset.phase=r.phase;}
  }
  function add(files){
    if(running||disposed)return;
    const rejected=[];
    for(const file of files){
      if(rows.length>=MAX_FILES){rejected.push('Maximum 10 files per batch.');break;}
      const reason=mediaIssue(file);
      if(reason){rejected.push(file.name+': '+reason);continue;}
      if(rows.some(r=>r.file.name===file.name&&r.file.size===file.size&&r.file.lastModified===file.lastModified))continue;
      const r={file,percent:0,phase:'ready',label:'Ready to upload',uploaded:false,path:null};
      const item=document.createElement('article');item.className='mu-file';
      const thumb=document.createElement('div');thumb.className='mu-thumb';
      if(file.type.startsWith('image/')){r.url=URL.createObjectURL(file);const img=document.createElement('img');img.alt='';img.src=r.url;thumb.append(img);}
      else thumb.textContent='VIDEO';
      const details=document.createElement('div');details.className='mu-details';
      const name=document.createElement('strong');name.textContent=file.name;
      const meta=document.createElement('small');meta.textContent=formatBytes(file.size);
      r.status=document.createElement('span');r.status.className='mu-status';
      r.progress=document.createElement('progress');r.progress.max=100;r.progress.setAttribute('aria-label','Upload progress for '+file.name);
      details.append(name,meta,r.progress,r.status);
      r.remove=document.createElement('button');r.remove.type='button';r.remove.className='quiet mu-remove';r.remove.textContent='Remove';r.remove.setAttribute('aria-label','Remove '+file.name);
      r.remove.onclick=()=>{if(running)return;if(r.url)URL.revokeObjectURL(r.url);rows=rows.filter(x=>x!==r);item.remove();update();};
      item.append(thumb,details,r.remove);r.item=item;rows.push(r);queue.append(item);
    }
    update();message(rejected.length?rejected.join(' '):rows.length?'Ready when you are.':'Select an image or video.');
    if(!rows.length&&rejected.length){q('[data-total]').hidden=false;}
  }
  q('[data-choose]').onclick=()=>input.click();
  input.onchange=()=>{add(Array.from(input.files));input.value='';};
  drop.ondragover=e=>{e.preventDefault();if(!running)drop.classList.add('dragging');};
  drop.ondragleave=()=>drop.classList.remove('dragging');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('dragging');add(Array.from(e.dataTransfer.files));};
  start.onclick=async()=>{
    if(running||disposed||!isCurrent())return;
    running=true;setWorking(true);if(close)close.disabled=true;update();
    try{
      for(const r of rows){
        if(r.phase==='done')continue;
        if(!isCurrent()||disposed){message('Session or business changed. Sign in and try again.');break;}
        try{
          if(!r.uploaded){
            r.phase='uploading';r.percent=0;r.label='Connecting to storage…';update();
            r.path=await transfer(r.file,p=>{if(disposed)return;r.percent=Math.max(r.percent,Math.min(100,Math.max(0,Number(p)||0)));r.label='Uploading · '+Math.floor(r.percent)+'%';update();}, (authorize)=>retryUploadAuthorization(authorize,()=>isCurrent()&&!disposed,()=>{r.label='Storage temporarily unavailable · retrying…';update();}));
            r.uploaded=true;r.percent=100;
          }
          if(!isCurrent()||disposed)throw Error('Session or business changed.');
          r.phase='saving';r.label='Transfer complete · saving to library…';update();
          await commit(r.file,r.path);
          r.phase='done';r.label='Added to media library';r.percent=100;update();
        }catch(e){
          r.phase='failed';r.label=uploadFailure(e,r.uploaded);
          update();if(!isCurrent()||disposed)break;
        }
      }
      if(!disposed){const done=rows.filter(r=>r.phase==='done').length;message(done+' of '+rows.length+' files added.'+(done<rows.length?' Retry unsuccessful files.':' Upload complete.'));if(done&&isCurrent())try{await onDone();}catch{message('Files saved. Refresh the library to see them.');}}
    }finally{running=false;setWorking(false);if(close)close.disabled=false;update();}
  };
  update();
}
