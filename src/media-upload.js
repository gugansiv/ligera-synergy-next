import { types } from '../lib/model.js';
import './media-upload.css';

const MAX_BYTES = 250 * 1024 * 1024;
const MAX_FILES = 24;
async function unpackRecovery(files){
        if(files.some(f=>/\.zip$/i.test(f.name))){
          const archive=files[0];
          if(files.length!==1||archive.size!==57015490)throw Error('Select only the original Bon-Appetit-24-Posters.zip or extract it and select the PNGs.');
          
          const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await archive.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
          if(digest!=='b6d23786869da28085168b6b2aaea06b846f38a1392f4ab1a73e064c6fed02b4')throw Error('This archive differs from the recovery ZIP. Extract it and select the PNGs.');
          const entries=[[75,2495710,"Bon Appetit Café Breakfasts in Aylesbury.png"],[2495778,4687573,"Bon Appetit Café Cold Drinks Menu.png"],[4687638,7042688,"Bon Appetit Café Desserts Menu.png"],[7042760,9474354,"Bon Appetit Café Lunch Favourites (1).png"],[9474424,11917140,"Bon Appetit Café Set Breakfasts (1).png"],[11917206,14345077,"Bon Appetit Café Toast Menu (1).png"],[14345144,16797973,"Bon Appetit Café burger menu (1).png"],[16798040,19024963,"Bon Appetit Café hot drinks menu.png"],[19025035,21583722,"Bon Appetit Café lunch favourites (2).png"],[21583788,24044883,"Bon Appetit Café salad menu (1).png"],[24044959,26509108,"Bon Appetit Café set breakfast poster (1).png"],[26509179,29027899,"Bon Appetit Café toasted panini menu.png"],[29027973,31196069,"Chicken Curry Poster with Drink Included.png"],[31196143,33496836,"Chilli Con Carne Poster With Drink Offer.png"],[33496902,35925051,"Classic British Lunch Favourites.png"],[35925117,38415614,"Jacket Potato Café Specials (1).png"],[38415683,40633200,"Lasagne special with drink included.png"],[40633267,42831044,"Little Appetites Kids Meal Poster.png"],[42831113,45187039,"Little Appetites Kids’ Café Menu.png"],[45187112,47402479,"Little Appetites children’s meal menu.png"],[47402546,49837778,"Sandwiches & Rolls Café Menu (1).png"],[49837856,52037049,"Shepherd’s Pie special with drink included.png"],[52037122,54369584,"Sunday Roast Poster with Drink Included.png"],[54369656,57013401,"Turkish Breakfast at Bon Appetit Café.png"]];
          files=entries.map(([start,end,name])=>new File([archive.slice(start,end)],name,{type:'image/png',lastModified:archive.lastModified}));
        }

return files;
}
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
  dialog('Upload media', '<section class="mu"><p class="mu-intro">Add images and videos to your media library.</p><div class="mu-drop"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4"/></svg><strong>Drag &amp; drop your files here</strong><span>or select files from your device</span><button type="button" data-choose>Browse files</button><input type="file" multiple hidden data-files></div><p class="mu-help">JPG, PNG, GIF, WebP, AVIF, MP4, WebM · Up to 250 MB each · 24 files per batch · Bon-Appetit-24-Posters.zip supported</p><div class="mu-queue" data-queue></div><div class="mu-total" hidden data-total><div><strong data-count></strong><span data-percent></span></div><progress max="100" value="0" data-progress aria-label="Total upload progress"></progress><p data-summary role="status" aria-live="polite"></p></div><div class="mu-footer"><span data-scope></span><button type="button" data-start disabled>Upload files</button></div></section>');
  const root=body.querySelector('.mu'), q=s=>root.querySelector(s), input=q('[data-files]'), drop=q('.mu-drop');
  const close=modal.querySelector('.modalhead button'), queue=q('[data-queue]'), start=q('[data-start]'), summary=q('[data-summary]');
  input.accept=[...Object.keys(types),'.zip','application/zip','application/x-zip-compressed'].join(',');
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
  let reading=false;
  async function add(files){
    if(running||disposed||reading)return;
    if(files.some(f=>/\.zip$/i.test(f.name))){
      q('[data-total]').hidden=false;
      if(rows.length){message('Open a fresh upload window to add the recovery ZIP.');return;}
      reading=true;
      message('Checking the 24-poster ZIP…');
      try{files=await unpackRecovery(files);}
      catch(e){message(e.message);return;}
      finally{reading=false;}
      if(disposed||!isCurrent())return;
    }
    const rejected=[];
    for(const file of files){
      if(rows.length>=MAX_FILES){rejected.push('Maximum 24 files per batch.');break;}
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
    update();message(rejected.length?rejected.join(' '):rows.length===24?'Uploads create new media. To repair existing playlist links, use Administrator → Media migration.':rows.length?'Ready when you are.':'Select an image or video.');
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
            r.path=await transfer(r.file,p=>{if(disposed)return;r.percent=Math.max(r.percent,Math.min(100,Math.max(0,Number(p)||0)));r.label='Uploading · '+Math.floor(r.percent)+'%';update();});
            r.uploaded=true;r.percent=100;
          }
          if(!isCurrent()||disposed)throw Error('Session or business changed.');
          r.phase='saving';r.label='Transfer complete · saving to library…';update();
          await commit(r.file,r.path);
          r.phase='done';r.label='Added to media library';r.percent=100;update();
        }catch(e){
          r.phase='failed';r.label=r.uploaded?'File transferred, library save failed. Retry to finish.':'Upload failed. Check storage or connection and retry.';
          if(e.status===401||e.status===403)r.label='Access expired or denied. Sign in again.';
          update();if(!isCurrent()||disposed)break;
        }
      }
      if(!disposed){const done=rows.filter(r=>r.phase==='done').length;message(done+' of '+rows.length+' files added.'+(done<rows.length?' Retry unsuccessful files.':' Upload complete.'));if(done&&isCurrent())try{await onDone();}catch{message('Files saved. Refresh the library to see them.');}}
    }finally{running=false;setWorking(false);if(close)close.disabled=false;update();}
  };
  update();
}
