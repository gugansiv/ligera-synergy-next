// Re-encode locally: square crop, no EXIF metadata, small database footprint.
const SIZE=160,MAX_BYTES=16384,MAX_INPUT=10*1024*1024;
export async function prepareAvatar(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size===0||file.size>MAX_INPUT)throw Error('Choose a JPG, PNG or WebP image up to 10 MB.');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Unable to open this image.'));image.src=url;});
  const w=image.naturalWidth,h=image.naturalHeight;
  if(!w||!h||w*h>40000000)throw Error('Choose an image smaller than 40 megapixels.');
  const canvas=document.createElement('canvas');canvas.width=canvas.height=SIZE;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image processing is unavailable.');
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,SIZE,SIZE);
  const side=Math.min(w,h);ctx.drawImage(image,(w-side)/2,(h-side)/2,side,side,0,0,SIZE,SIZE);
  for(const quality of [.85,.72,.58,.45,.3,.15]){
   const data=canvas.toDataURL('image/jpeg',quality);
   if(data.startsWith('data:image/jpeg;base64,')&&Math.ceil(data.split(',')[1].length*3/4)<=MAX_BYTES)return data;
  }
  throw Error('Unable to compress this image. Choose another photo.');
 }finally{URL.revokeObjectURL(url);}
}
export function showAvatar(host,photo,name=''){
 host.replaceChildren();
 if(typeof photo==='string'&&photo.startsWith('data:image/jpeg;base64,')){
  const image=document.createElement('img');image.alt='';image.src=photo;
  image.onerror=()=>{image.remove();host.textContent=initials(name);};host.append(image);
 }else host.textContent=initials(name);
}
function initials(name){return String(name||'User').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase()||'U';}
export function avatarEditor(editor,user){
 const input=editor.querySelector('[data-avatar-file]'),preview=editor.querySelector('[data-avatar-preview]'),remove=editor.querySelector('[data-avatar-remove]'),status=editor.querySelector('[data-avatar-status]');
 let photo=user.avatar||null,changed=false,busy=false,seq=0;
 const draw=()=>{showAvatar(preview,photo,user.displayName||user.username);remove.disabled=!photo||busy;};
 input.onchange=async()=>{
  const file=input.files[0];if(!file)return;
  const request=++seq;busy=true;status.textContent='Preparing photo…';draw();
  try{const result=await prepareAvatar(file);if(request!==seq||!editor.isConnected)return;photo=result;changed=true;status.textContent='Photo ready. Save changes to update your profile.';}
  catch(e){if(request===seq&&editor.isConnected)status.textContent=e.message;}
  finally{if(request===seq){busy=false;input.value='';draw();}}
 };
 remove.onclick=()=>{seq++;busy=false;photo=null;changed=true;input.value='';status.textContent='Photo will be removed when you save changes.';draw();};
 draw();
 return {get busy(){return busy;},get changed(){return changed;},get photo(){return photo;}};
}
