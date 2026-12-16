// Retry only authorization (no bytes have been transferred yet).
export async function retryUploadAuthorization(authorize,isCurrent=()=>true,onRetry=()=>{},sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))) {
  for(let attempt=0;;attempt++){
    if(!isCurrent())throw Error('Session or business changed.');
    try{return await authorize();}
    catch(error){
      const status=error?.status;
      const transient=[408,500,502,504].includes(status)||(!status&&/network|fetch|timed out|connection/i.test(error?.message||''));
      if(!transient||attempt>=2||!isCurrent())throw error;
      onRetry();await sleep(800*2**attempt);
    }
  }
}
export function uploadFailure(error,saved=false){
  const status=error?.status;
  const message=String(error?.message||'');
  if(status===401||status===403)return 'Access expired or denied. Sign in again or ask your administrator.';
  if(saved)return 'File transferred; library save failed. Retry to finish without uploading again.';
  if(status===429||/quota|usage limit|rate limit|store.*suspended|store.*disabled/i.test(message))return 'Storage limit reached or service restricted. Ask the administrator to check Blob usage.';
  if(/missing|not configured|unavailable|invalid token|valid token|access denied/i.test(message)||status===503)return 'Storage configuration or credentials unavailable. Ask the administrator to check the media store connection.';
  if(status===413||/too large|size limit/i.test(message))return 'File exceeds the storage upload size limit.';
  if(status===415||/content type|unsupported file/i.test(message))return 'Storage rejected this file type.';
  if(/network|fetch|timed out|connection/i.test(message)||status===408)return 'Network connection interrupted. Retry the upload.';
  if(status===400&&/invalid media path/i.test(message))return 'Invalid media path. Refresh the studio and retry.';
  return 'Upload failed'+(Number.isInteger(status)?' (HTTP '+status+')':'')+'. Check the media store or contact the administrator.';
}
