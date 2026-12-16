// Small, private avatar thumbnails stored with the account record, never in Blob.
export const AVATAR_MAX_BYTES=16384;
export function validAvatar(value){
 if(value===null)return true;
 const prefix='data:image/jpeg;base64,';
 if(typeof value!=='string'||!value.startsWith(prefix)||value.length>prefix.length+Math.ceil(AVATAR_MAX_BYTES/3)*4)return false;
 const encoded=value.slice(prefix.length);
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return false;
 const bytes=Buffer.from(encoded,'base64');
 if(bytes.length<20||bytes.length>AVATAR_MAX_BYTES||bytes.toString('base64')!==encoded||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)return false;
 // Verify bounded JPEG dimensions before accepting a scan.
 let offset=2,dimensions=false;
 while(offset+4<=bytes.length){
  if(bytes[offset++]!==255)return false;
  while(bytes[offset]===255)offset++;
  const marker=bytes[offset++];
  if(marker===218)return dimensions&&offset+2<=bytes.length&&bytes.readUInt16BE(offset)>=2&&offset+bytes.readUInt16BE(offset)<bytes.length-2;
  if(marker===217||marker===216||marker===0||marker===1||(marker>=208&&marker<=215))return false;
  if(offset+2>bytes.length)return false;
  const length=bytes.readUInt16BE(offset);
  if(length<2||offset+length>bytes.length-2)return false;
  if([192,193,194].includes(marker)){
   if(length<8||dimensions||bytes[offset+2]!==8)return false;
   const height=bytes.readUInt16BE(offset+3),width=bytes.readUInt16BE(offset+5);
   if(width!==160||height!==160)return false;
   dimensions=true;
  }
  offset+=length;
 }
 return false;
}
