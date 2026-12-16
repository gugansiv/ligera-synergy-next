// Browser-side crop and compression: the original photo is never uploaded.
const SIZE=160,MAX_BYTES=16384,MAX_INPUT=50*1024*1024,MAX_PIXELS=64000000;
export function cropRect(width,height,zoom=1,x=50,y=50){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw Error('Invalid photo dimensions.');
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,Number.isFinite(v)?v:min));
 const side=Math.min(width,height)/clamp(zoom,1,4);
 return {x:(width-side)*clamp(x,0,100)/100,y:(height-side)*clamp(y,0,100)/100,side};
}
async function openPhoto(file){
 if(!file||!file.size)throw Error('Choose a photo to get started.');
 if(file.size>MAX_INPUT)throw Error('This photo is too large for the browser to process safely. Please choose a smaller copy (up to 50 MB).');
 if(/svg/i.test(file.type)||/\.svgz?$/i.test(file.name||''))throw Error('Choose a regular photograph instead of an SVG graphic.');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Your browser cannot open this photo. Try saving it as a JPG or PNG and choose it again.'));image.src=url;});
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>MAX_PIXELS)throw Error('This photo is too large to edit safely. Please choose a smaller copy.');
  return image;
 }finally{URL.revokeObjectURL(url);}
}
function paint(canvas,image,zoom,x,y){
 const rect=cropRect(image.naturalWidth,image.naturalHeight,zoom,x,y),ctx=canvas.getContext('2d');
 if(!ctx)throw Error('Image editing is unavailable in this browser.');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(image,rect.x,rect.y,rect.side,rect.side,0,0,canvas.width,canvas.height);
}
export function encodeAvatar(image,zoom=1,x=50,y=50){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=SIZE;
 paint(canvas,image,zoom,x,y);
 for(const quality of [.88,.75,.62,.5,.38,.25,.12,.05]){
  const data=canvas.toDataURL('image/jpeg',quality),encoded=data.split(',')[1]||'';
  const bytes=encoded.length*3/4-(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0);
  if(data.startsWith('data:image/jpeg;base64,')&&bytes<=MAX_BYTES)return data;
 }
 throw Error('We could not prepare this photo. Please choose another image.');
}
export async function prepareAvatar(file){return encodeAvatar(await openPhoto(file));}
export function showAvatar(host,photo,name=''){
 host.replaceChildren();
 if(typeof photo==='string'&&photo.startsWith('data:image/jpeg;base64,')){
  const image=document.createElement('img');image.alt='';image.src=photo;
  image.onerror=()=>{if(image.parentNode===host){image.remove();host.textContent=initials(name);}};host.append(image);
 }else host.textContent=initials(name);
}
function initials(name){return String(name||'User').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase()||'U';}
export function avatarEditor(editor,user){
 const input=editor.querySelector('[data-avatar-file]'),preview=editor.querySelector('[data-avatar-preview]'),remove=editor.querySelector('[data-avatar-remove]'),status=editor.querySelector('[data-avatar-status]');
 const crop=editor.querySelector('[data-avatar-crop]'),canvas=crop.querySelector('canvas'),zoom=crop.querySelector('[data-crop-zoom]'),horizontal=crop.querySelector('[data-crop-x]'),vertical=crop.querySelector('[data-crop-y]');
 let photo=user.avatar||null,changed=false,loading=false,seq=0,image=null,drag=null;
 const busy=()=>loading||!!image;
 function draw(){showAvatar(preview,photo,user.displayName||user.username);remove.disabled=!photo||busy();}
 function redraw(){
  if(!image)return;
  paint(canvas,image,Number(zoom.value),Number(horizontal.value),Number(vertical.value));
  crop.querySelector('[data-crop-level]').textContent=Number(zoom.value).toFixed(1)+'×';
 }
 function reset(){zoom.value='1';horizontal.value=vertical.value='50';redraw();}
 function closeCrop(){image=null;drag=null;crop.hidden=true;canvas.getContext('2d')?.clearRect(0,0,canvas.width,canvas.height);draw();}
 input.onchange=async()=>{
  const file=input.files[0];if(!file)return;
  const request=++seq;loading=true;closeCrop();status.textContent='Opening your photo…';draw();
  try{
   const next=await openPhoto(file);if(request!==seq||!editor.isConnected)return;
   image=next;crop.hidden=false;reset();status.textContent='Move and zoom your photo, then select Use photo.';
  }catch(e){if(request===seq&&editor.isConnected){closeCrop();status.textContent=e.message;}}
  finally{if(request===seq){loading=false;input.value='';draw();}}
 };
 for(const control of [zoom,horizontal,vertical])control.oninput=redraw;
 crop.querySelector('[data-crop-reset]').onclick=reset;
 crop.querySelector('[data-crop-cancel]').onclick=()=>{closeCrop();status.textContent='Photo selection cancelled.';};
 crop.querySelector('[data-crop-use]').onclick=()=>{
  if(!image)return;
  try{photo=encodeAvatar(image,Number(zoom.value),Number(horizontal.value),Number(vertical.value));changed=true;closeCrop();status.textContent='Photo ready. Select Save changes to finish.';}
  catch(e){status.textContent=e.message;}
 };
 canvas.onpointerdown=e=>{if(!image||e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);};
 canvas.onpointermove=e=>{
  if(!image||drag?.id!==e.pointerId)return;
  const w=image.naturalWidth,h=image.naturalHeight,rect=cropRect(w,h,Number(zoom.value)),bounds=canvas.getBoundingClientRect();
  if(bounds.width&&w>rect.side)horizontal.value=String(Math.max(0,Math.min(100,Number(horizontal.value)-(e.clientX-drag.x)*rect.side/bounds.width/(w-rect.side)*100)));
  if(bounds.height&&h>rect.side)vertical.value=String(Math.max(0,Math.min(100,Number(vertical.value)-(e.clientY-drag.y)*rect.side/bounds.height/(h-rect.side)*100)));
  drag.x=e.clientX;drag.y=e.clientY;redraw();
 };
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null;};
 remove.onclick=()=>{seq++;loading=false;closeCrop();photo=null;changed=true;input.value='';status.textContent='Photo will be removed when you save changes.';draw();};
 draw();
 return {get busy(){return busy();},get changed(){return changed;},get photo(){return photo;}};
}
