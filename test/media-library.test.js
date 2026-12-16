import test from 'node:test';
import assert from 'node:assert/strict';
import { mediaKind, thumbnailMarkup } from '../src/media-library.js';
import { workspaceViews } from '../src/workspace-views.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
test('library thumbnails are accessible preview buttons, not public media links',()=>{
  const video=thumbnailMarkup({id:'v',mime:'video/mp4',name:'A "<clip>"'},esc);
  assert.match(video,/data-action="preview"/);
  assert.match(video,/data-kind="Video"/);
  assert.match(video,/aria-label="Play A &quot;&lt;clip&gt;&quot;"/);
  assert.match(video,/thumbnail-play/);
  assert.doesNotMatch(video,/\bsrc=|<video|<img/);
  assert.equal(mediaKind('image/png'),'Image');
  assert.equal(mediaKind('text/html'),'Web page');
  assert.equal(mediaKind('text/plain'),'Notice');
});
test('grid and table provide previews, search and readable media types',()=>{
  const state={screens:[],assets:[{id:'a',name:'Menu',mime:'image/png'},{id:'b',name:'Promotion',mime:'video/mp4'}]};
  const views=workspaceViews({state,esc,btn:(action,label,id)=>'<button data-action="'+action+'" data-id="'+id+'">'+label+'</button>',more:()=>'',seen:()=>'',listName:()=>'',currentList:()=>''});
  for(const type of ['Grid','Table']){
    const result=views.media(type,'');
    assert.match(result.results,/library-thumbnail/);
    assert.match(result.results,/>Play<\/button>/);
    assert.match(result.results,/>View<\/button>/);
    assert.match(result.toolbar,/asset-search/);
    assert.doesNotMatch(views.media(type,'promotion').results,/Menu/);
  }
});
