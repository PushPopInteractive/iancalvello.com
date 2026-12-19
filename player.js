'use strict';
const $=id=>document.getElementById(id);
const audio=$('audio'), lyrics=$('lyrics'), seek=$('seek'), canvas=$('bars');
const icons={
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 7.5l8.5 6 8.5-6"/>',
 flip:'<path d="M14 3H6a2 2 0 0 0-2 2v11m6 4h8a2 2 0 0 0 2-2V8M1 13l3 3 3-3m10-2 3-3 3 3"/><path d="M9 8h6v7H9z"/>',
 play:'<path fill="currentColor" stroke="none" d="M5 3.9q0-2.1 2-1L21 11q1.6 1 0 2L7 21.1q-2 1.1-2-1Z"/>',
 pause:'<path stroke="none" fill="currentColor" d="M5 3h5v18H5zm9 0h5v18h-5z"/>',
 prev:'<path fill="currentColor" stroke="none" d="M3 4h3v16H3zm17 0v16L6 12z"/>',
 next:'<path fill="currentColor" stroke="none" d="M18 4h3v16h-3zM4 4v16l14-8z"/>',
 list:'<path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/>',
 share:'<path d="M12 15V2m-4.5 4.5L12 2l4.5 4.5M6 10H4v11h16V10h-2"/>',
 shuffle:'<path d="M3 6h2.5c6 0 7 12 13 12H21m-3-3 3 3-3 3M3 18h2.5c2 0 3.4-1.6 4.5-3.3m4-5.4C15.3 7.6 16.4 6 18.5 6H21m-3-3 3 3-3 3"/>',
 volume:'<path d="M3 9h4l5-4v14l-5-4H3zm13-1a6 6 0 010 8m3-11a10 10 0 010 14"/>',
 mute:'<path d="M3 9h4l5-4v14l-5-4H3zm13 0 6 6m0-6-6 6"/>',
 lyrics:'<path d="M2.5 5h11M2.5 10.5h10M2.5 16h5M17.5 17V4l4 2.5"/><ellipse cx="14.5" cy="17.5" rx="4" ry="3.1" transform="rotate(-19 14.5 17.5)" fill="currentColor" stroke="none"/>',
 up:'<path d="M12 21V3M5 10l7-7 7 7"/>',down:'<path d="m5 9 7 7 7-7"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 sync:'<path d="M3 11v2m4-6v10m5-15v20m5-15v10m4-6v2"/>',
 copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/>'
};
const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(e=>e.outerHTML=icon(e.dataset.icon));
const two=n=>String(n).padStart(2,'0');
const clock=t=>Math.floor(t/60)+':'+two(Math.floor(t%60));
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let current=0, shown=-1, activeLine=-1, order=tracks.map((_,i)=>i), lyricRows=[], following=true, timer;
function notify(text){$('notice').textContent=text;$('notice').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('notice').hidden=true,3800)}
const rows=tracks.map((track,i)=>{
 const li=document.createElement('li');
 li.innerHTML='<button class="track"><span class="number">'+two(i+1)+'</span>'+icon('play')+'<span></span></button>'+
 (track.lyrics?'<button class="trackLyrics">'+icon('lyrics')+'<span>Lyrics</span></button>':'');
 const play=li.firstChild;
 play.lastChild.textContent=track.title;
 play.onclick=()=>toggle(i);
 if(track.lyrics){
  const btn=li.querySelector('.trackLyrics');
  btn.setAttribute('aria-label',track.title+' lyrics');
  btn.onclick=()=>openLyrics(i);
  $('choose').add(new Option(track.title,i));
 }
 $('list').append(li);
 return li;
});
const playing=()=>!audio.paused && !audio.ended;
function showPlay(button,paused,title){
 const symbol=paused?'play':'pause';
 if(button.dataset.symbol!==symbol){
  button.querySelector('svg').outerHTML=icon(symbol);button.dataset.symbol=symbol;
 }
 button.setAttribute('aria-label',(paused?'Play ':'Pause ')+title+' preview');
}
function refresh(){
 const off=!playing();
 $('now').textContent=tracks[current].title;
 $('playerLyrics').disabled=!tracks[current].lyrics;
 showPlay($('play'),off,tracks[current].title);
 showPlay($('playAlbum'),off,'album previews');
 $('playAlbum').querySelector('span').textContent=off?(audio.currentTime>0&&!audio.ended?'Resume':'Preview album'):'Pause';
 $('playAlbum').setAttribute('aria-label',$('playAlbum').lastChild.textContent+(off&&(!audio.currentTime||audio.ended)?'':' previews'));
 rows.forEach((row,i)=>{
  row.classList.toggle('current',i===current);
  showPlay(row.firstChild,off||current!==i,tracks[i].title);
 });
 if(shown>=0)showPlay($('lyricPlay'),off||shown!==current,tracks[shown].title);
 if('mediaSession' in navigator)navigator.mediaSession.playbackState=off?'paused':'playing';
}
// The host may return the entire MP3 for a range request. A local object URL
// lets the browser seek accurately even when the host cannot serve byte ranges.
const clips=new Map();
let selection=0, intent=0, ready=null, pendingSeek=null;
function clipSource(i){
 const url='audio/'+two(i+1)+'.mp3';
 if(location.protocol==='file:')return Promise.resolve(url);
 if(!clips.has(i)){
  clips.set(i,fetch(url).then(r=>{
   if(!r.ok)throw Error('Clip unavailable');
   return r.blob();
  }).then(blob=>URL.createObjectURL(blob)).catch(()=>{clips.delete(i);return url}));
 }
 return clips.get(i);
}
function load(i){
 current=i;
 const id=++selection;
 intent++;
 pendingSeek=null;
 audio.pause();
 audio.removeAttribute('src');audio.load();
 ready=clipSource(i).then(url=>{
  if(id!==selection)return;
  audio.src=url;
  if(pendingSeek!==null)audio.currentTime=pendingSeek;
 });
 seek.max=tracks[i].duration;
 $('duration').textContent=clock(Math.round(tracks[i].duration));
 if('mediaSession' in navigator && window.MediaMetadata){
  navigator.mediaSession.metadata=new MediaMetadata({title:tracks[i].title+' (Preview)',artist:'Ian Calvello',album:'For What It’s Worth',artwork:location.protocol==='file:'?[]:[{src:'images/album.webp',type:'image/webp',sizes:'1400x1400'}]});
 }
 if(lyrics.open&&shown!==i){if(tracks[i].lyrics)renderLyrics(i);else lyrics.close()}
 refresh();updateTime();
}
async function start(){
 const id=++intent;
 await ready;
 if(id!==intent)return;
 if(audio.ended)audio.currentTime=0;
 if(lyrics.open&&shown===current&&following&&audio.currentTime<.1)lyricRows[0]?.btn.scrollIntoView({block:'center'});
 audio.play().catch(e=>{if(e.name!=='AbortError')notify('Couldn’t play this track. Please try again.')});
}
function toggle(i){
 if(i===current&&playing()){audio.pause();return}
 if(current!==i)load(i);
 start();
}
function move(delta,auto=false){
 const next=order.indexOf(current)+delta;
 if(auto&&next>=order.length){load(order[0]);return}
 load(order[(next+order.length)%order.length]);start();
}
$('play').onclick=$('playAlbum').onclick=()=>toggle(current);
$('prev').onclick=()=>move(-1);
$('next').onclick=()=>move(1);
$('shuffle').onclick=()=>{
 const on=$('shuffle').getAttribute('aria-pressed')!=='true';
 $('shuffle').setAttribute('aria-pressed',on);
 order=tracks.map((_,i)=>i);
 if(on){
  for(let i=order.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];
  }
  if(audio.currentTime>0||playing())order.unshift(...order.splice(order.indexOf(current),1));
  else {if(order[0]===current)[order[1],order[0]]=[order[0],order[1]];load(order[0]);start()}
 }
 notify(on?'Shuffle on':'Playing in album order');
};
if('mediaSession' in navigator){
 for(const [action,fn] of Object.entries({nexttrack:()=>move(1),previoustrack:()=>move(-1),play:start,pause:()=>audio.pause()})){
  try{navigator.mediaSession.setActionHandler(action,fn)}catch{}
 }
}
audio.addEventListener('ended',()=>{if(lyrics.open){refresh();return}move(1,true)});
for(const ev of ['play','pause','playing'])audio.addEventListener(ev,refresh);
function draw(){
 const ctx=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight,scale=window.devicePixelRatio||1;
 if(!w||!h)return;
 if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
  canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
 }
 ctx.setTransform(scale,0,0,scale,0,0);ctx.clearRect(0,0,w,h);
 const p=audio.currentTime/tracks[current].duration;
 if(h<10){
  ctx.fillStyle='#47525d';ctx.fillRect(0,0,w,h);ctx.fillStyle='#f2c276';ctx.fillRect(0,0,w*p,h);return;
 }
 const peaks=tracks[current].peaks, n=Math.min(peaks.length,Math.floor(w/4));
 for(let i=0;i<n;i++){
  const x=i*w/n, ht=Math.max(3,Math.round(peaks[Math.floor(i*peaks.length/n)]*.32));
  ctx.fillStyle=i/n<=p?'#f5c376':'#758290';
  ctx.beginPath();ctx.roundRect(x,(h-ht)/2,2.4,ht,1.2);ctx.fill();
 }
}
function updateTime(){
 const t=audio.currentTime;
 $('elapsed').textContent=clock(t);
 seek.value=t;seek.setAttribute('aria-valuetext',clock(t)+' of '+$('duration').textContent);
 draw();if(lyrics.open)markLine();
}
function jump(t){
 pendingSeek=t;
 if(audio.hasAttribute('src')){audio.currentTime=t;if(audio.readyState>=1)pendingSeek=null}
 updateTime();
}
seek.oninput=()=>jump(Number(seek.value));
audio.addEventListener('timeupdate',updateTime);
audio.addEventListener('loadedmetadata',()=>{
 if(pendingSeek!==null)audio.currentTime=pendingSeek;
 pendingSeek=null;updateTime();
});
new ResizeObserver(draw).observe(canvas);
let oldVolume=1;
function volumeChanged(){
 const v=audio.muted?0:audio.volume;
 $('volume').value=v;$('volume').style.setProperty('--vol',v*100+'%');
 $('sound').setAttribute('aria-label',v?'Mute':'Unmute');
 $('sound').innerHTML=icon(v?'volume':'mute');
}
$('volume').oninput=e=>{audio.muted=false;audio.volume=Number(e.target.value);if(audio.volume)oldVolume=audio.volume};
$('sound').onclick=()=>{if(!audio.volume){audio.volume=oldVolume;audio.muted=false}else audio.muted=!audio.muted};
audio.onvolumechange=volumeChanged;
document.addEventListener('keydown',e=>{
 if(e.code==='Space'&&e.target===document.body&&!document.querySelector('dialog[open]')){e.preventDefault();toggle(current)}
});
function setFollow(value){following=value;$('follow').setAttribute('aria-pressed',value)}
function markLine(force=false){
 const next=shown===current?lyricRows.findLastIndex(o=>o.t<=audio.currentTime+.07):-1;
 if(next===activeLine&&!force)return;
 lyricRows[activeLine]?.btn.classList.remove('sung');
 activeLine=next;
 if(next<0)return;
 const line=lyricRows[next].btn;line.classList.add('sung');
 const scroller=$('lines');
 if(following)scroller.scrollTo({top:scroller.scrollTop+line.getBoundingClientRect().top-scroller.getBoundingClientRect().top-scroller.clientHeight*.36,behavior:force||reduced.matches?'instant':'smooth'});
}
function renderLyrics(index){
 shown=index;activeLine=-1;lyricRows=[];setFollow(true);
 $('choose').value=String(index);
 const scroller=$('lines');scroller.replaceChildren();
 tracks[index].lyrics.forEach(group=>{
  const stanza=document.createElement('div');
  for(const [t,words] of group){
   if(t===null){
    const line=document.createElement('span');line.textContent=words;stanza.append(line);continue;
   }
   const btn=document.createElement('button');btn.textContent=words;
   btn.title='Play this line in the preview';
   btn.onclick=()=>{
    if(current!==index)load(index);
    setFollow(true);jump(Math.max(t-.18,0));start();
   };
   stanza.append(btn);lyricRows.push({btn,t});
  }
  scroller.append(stanza);
 });
 scroller.scrollTop=0;refresh();markLine(true);
}
function openLyrics(i){
 if(!lyrics.open)lyrics.showModal();
 renderLyrics(i);
}
$('choose').onchange=()=>renderLyrics(Number($('choose').value));
$('lyricPlay').onclick=()=>toggle(shown);
$('follow').onclick=()=>{setFollow(!following);if(following)markLine(true)};
for(const ev of ['wheel','touchmove'])$('lines').addEventListener(ev,()=>setFollow(false),{passive:true});
document.querySelectorAll('[data-lyrics]').forEach(b=>b.onclick=()=>openLyrics(tracks[current].lyrics?current:0));
function showCover(back){
 const picture=$('side');
 picture.src=back?'images/back.webp':'images/album.webp';
 picture.alt=back?'A navy jacket and solid burgundy tie drape over an empty wooden chair under golden stage lights. Side A lists tracks 1 to 7 and Side B lists tracks 8 to 14.':'Ian Calvello, For What It’s Worth';
 $('flip').lastChild.textContent=back?'View front cover':'View back cover';
 if(!$('artwork').open)$('artwork').showModal();
}
$('zoom').onclick=()=>showCover(false);
$('seeBack').onclick=()=>showCover(true);
$('turn').onclick=$('flip').onclick=()=>showCover($('side').src.endsWith('/album.webp'));
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{
 const r=d.getBoundingClientRect();
 if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close();
}));
$('share').onclick=$('footShare').onclick=()=>{
 const local=location.protocol==='file:'||['127.0.0.1','localhost','::1'].includes(location.hostname);
 $('private').hidden=!local;
 $('url').value=local?'https://iancalvello.com/':location.origin+'/';
 $('copy').lastChild.textContent='Copy link';$('sharing').showModal();
};
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText($('url').value);$('copy').lastChild.textContent='Copied'}
 catch{$('url').focus();$('url').select();$('copy').lastChild.textContent=document.execCommand('copy')?'Copied':'Select link'}
};
window.addEventListener('scroll',()=>{
 const bio=$('about').getBoundingClientRect().top<innerHeight*.55;
 $('musicLink').classList.toggle('active',!bio);$('aboutLink').classList.toggle('active',bio)
},{passive:true});
load(0);
