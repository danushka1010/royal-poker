"use strict";
const el=id=>document.getElementById(id);
const canvas=el('canvas'), play=el('play'), cover=el('status'), progress=el('progress');
const tip=el('tip'), step=el('step'), amount=el('amount'), meter=el('meter');
let phase='idle', engine;
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.style.touchAction='none';
canvas.addEventListener('wheel',e=>e.preventDefault(),{passive:false});
canvas.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault()});
const full=el('full');
const inFullScreen=()=>!!(document.fullscreenElement||document.webkitFullscreenElement);
function reflectMode(){
  full.title=full.ariaLabel=inFullScreen()?'Выйти из полноэкранного режима':'На весь экран';
  if(phase==='done')canvas.focus({preventScroll:true});
}
const hint=el('screenHint');
let hintTimer;
function hintFull(){
  hint.hidden=false;
  clearTimeout(hintTimer);hintTimer=setTimeout(()=>{hint.hidden=true},8500);
}
function switchScreen(){
  hint.hidden=true;
  try{
    const root=document.documentElement,exit=inFullScreen();
    const toggle=exit?(document.exitFullscreen||document.webkitExitFullscreen):(root.requestFullscreen||root.webkitRequestFullscreen);
    if(!toggle){hintFull();return}
    const result=toggle.call(exit?document:root);
    if(result?.catch)result.catch(hintFull);
  }catch{hintFull()}
}
window.royalFullscreen=switchScreen;
full.onclick=switchScreen;
el('retryScreen').onclick=switchScreen;
el('closeScreenHint').onclick=()=>{hint.hidden=true;if(phase==='done')canvas.focus()};
document.addEventListener('fullscreenchange',reflectMode);
document.addEventListener('webkitfullscreenchange',reflectMode);
window.addEventListener('keydown',event=>{
  if(event.altKey&&!event.ctrlKey&&!event.metaKey&&(event.key==='Enter'||event.code==='NumpadEnter')){
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.repeat)switchScreen();
  }
},true);
window.royalAsset=async name=>{
  if(!Object.prototype.hasOwnProperty.call(files,name))return fetch(name);
  const r=await fetch(files[name]);
  if(!r.ok) throw new Error('Ошибка загрузки '+name+' ('+r.status+')');
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip')),{headers:{'Content-Type':name.endsWith('.wasm')?'application/wasm':'application/octet-stream','Content-Length':String(config.fileSizes[name])}});
};
window.royalReady=()=>{
  if(phase==='done'||phase==='error')return;
  phase='done';
  meter.style.width='100%';
  step.textContent='Добро пожаловать';
  amount.textContent='100%';
  cover.style.opacity='0';
  canvas.focus();
  setTimeout(()=>{cover.hidden=true;canvas.focus()},380);
};
function fail(reason){
  phase='error';
  el("loginForm").hidden=true;
  cover.style.opacity='1';cover.hidden=false;progress.hidden=true;play.hidden=false;
  play.querySelector('span').textContent='Перезагрузить';
  tip.textContent=reason.message||String(reason);
  play.onclick=()=>location.reload();
}
function update(current,total){
  if(phase==='done'||phase==='error'||!total)return;
  const ratio=Math.min(100,Math.floor(100*current/total));
  meter.style.width=ratio+'%';amount.textContent=ratio+'%';
  if(ratio===100){
    phase='init';progress.classList.add('busy');step.textContent='Подготовка 3D-зала';amount.textContent='';
    tip.textContent='При первом запуске подготовка графики может занять до двух минут. Оставьте вкладку открытой.';
  }
}
play.onclick=async()=>{
  if(phase!=='idle')return;
  try{
    if(typeof Engine==='undefined'||typeof config==='undefined')throw new Error('Проверьте подключение к интернету.');
    if(!('DecompressionStream' in window))throw new Error('Откройте игру в свежей версии Chrome, Edge или Firefox.');
    const missing=Engine.getMissingFeatures({threads:false});
    if(missing.length)throw new Error('Для игры включите аппаратное ускорение и WebGL 2. '+missing.join(' '));
    phase='loading';el('loginForm').hidden=true;play.hidden=true;progress.hidden=false;tip.textContent='Загружаем карты, персонажей и залы.';
    config.canvas=canvas;
    config.onProgress=update;
    config.onExit=()=>fail('Сеанс завершён.');
    engine=new Engine(config);
    await engine.startGame();
  }catch(e){console.error(e);fail(e)}
};
canvas.addEventListener('webglcontextlost',()=>fail('Связь с видеокартой прервана. Перезагрузите игру.'));
