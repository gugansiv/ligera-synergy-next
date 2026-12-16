import './media-library.css';

export function mediaKind(mime) {
  if (typeof mime !== 'string') return 'File';
  if (mime.startsWith('image/')) return 'Image';
  if (mime.startsWith('video/')) return 'Video';
  if (mime === 'text/html') return 'Web page';
  if (mime === 'text/plain') return 'Notice';
  return 'File';
}
export function thumbnailMarkup(asset, esc) {
  const kind=mediaKind(asset.mime);
  const icon=kind==='Video'?'▶':kind==='Image'?'▧':kind==='Web page'?'↗':'≡';
  return '<button type="button" class="library-thumbnail" data-action="preview" data-id="'+esc(asset.id)+'" data-kind="'+kind+'" aria-label="'+esc((kind==='Video'?'Play ':'View ')+asset.name)+'"><span class="thumbnail-placeholder" aria-hidden="true">'+icon+'</span><span class="thumbnail-label">'+kind+'</span>'+(kind==='Video'?'<span class="thumbnail-play" aria-hidden="true">▶</span>':'')+'</button>';
}

// Only request URLs for visible cards. Video tiles fetch metadata/initial frames,
// never autoplay or preload an entire batch. A failed frame keeps the play button.
export function hydrateThumbnails(root, resolve, isCurrent=()=>true) {
  let stopped=false, active=0;
  const queue=[], cleanups=new Set();
  const pending=new Set([...root.querySelectorAll('.library-thumbnail')].filter(n=>['Image','Video'].includes(n.dataset.kind)));
  const valid=node=>!stopped&&isCurrent()&&root.isConnected&&node.isConnected&&root.contains(node);
  function pump() {
    while(!stopped&&active<2&&queue.length){
      const node=queue.shift();if(!valid(node))continue;
      active++;
      void load(node).finally(()=>{active--;pump();});
    }
  }
  async function load(node) {
    try{
      const {url}=await resolve(node.dataset.id);
      if(!valid(node)||typeof url!=='string'||!/^https:\/\//i.test(url))return;
      const video=node.dataset.kind==='Video';
      const media=document.createElement(video?'video':'img');
      media.className='thumbnail-media';media.setAttribute('aria-hidden','true');
      if(video){media.muted=true;media.playsInline=true;media.preload='metadata';media.tabIndex=-1;}
      else{media.alt='';media.decoding='async';}
      await new Promise(resolveLoad=>{
        let done=false;
        const finish=ok=>{
          if(done)return;done=true;clearTimeout(timer);
          media.removeEventListener('error',error);media.removeEventListener('load',ready);media.removeEventListener('loadeddata',ready);media.removeEventListener('loadedmetadata',metadata);media.removeEventListener('seeked',ready);
          cleanups.delete(cancel);
          if(ok&&valid(node)){node.prepend(media);node.classList.add('has-thumbnail');if(video)media.pause();}
          else{media.removeAttribute('src');if(video)media.load();media.remove();}
          resolveLoad();
        };
        const error=()=>finish(false),ready=()=>finish(true),cancel=()=>finish(false);
        const metadata=()=>{if(media.readyState>=2){ready();return;}try{if(Number.isFinite(media.duration)&&media.duration>0.2)media.currentTime=0.1;}catch{}};
        const timer=setTimeout(error,12000);
        cleanups.add(cancel);
        media.addEventListener('error',error);
        if(video){media.addEventListener('loadeddata',ready);media.addEventListener('loadedmetadata',metadata);media.addEventListener('seeked',ready);}
        else media.addEventListener('load',ready);
        media.src=url;
      });
    }catch{/* Keep the type placeholder and explicit preview action. */}
  }
  const enqueue=node=>{if(pending.delete(node)){queue.push(node);pump();}};
  let observer;
  if(typeof IntersectionObserver==='function'){
    observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);enqueue(entry.target);}}, {rootMargin:'100px'});
    for(const node of pending)observer.observe(node);
  }else for(const node of pending)enqueue(node);
  return ()=>{
    stopped=true;observer?.disconnect();queue.length=0;pending.clear();
    for(const cancel of [...cleanups])cancel();
    for(const video of root.querySelectorAll('video.thumbnail-media')){video.pause();video.removeAttribute('src');video.load();}
  };
}
