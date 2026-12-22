(() => {
  'use strict';
  const API='https://royal-poker-players-1010.aquaticdance256.chatgpt.site/v1/';
  const by=id=>document.getElementById(id);
  const form=by('loginForm'), enter=by('enterGame'), guest=by('guest'), nick=by('nick');
  const password=by('pass'), repeat=by('repeat'), error=by('entryError');
  const join=(location.hash.match(/^#room=(\d{6})$/)||[])[1]||'';
  let registering=false, submitting=false, session='', account='', room=null, generation=0, rankRequest=0;
  let inbox=[];
  const messages={
    badlogin:'Проверь логин и пароль.', taken:'Этот логин уже занят. Выбери другой или перейди во «Вход».',
    format:'Логин от 3 до 16 символов. Подойдут русские и латинские буквы, цифры, дефис и подчёркивание.',
    slow:'Слишком много попыток. Попробуй через несколько минут.', auth:'Сеанс истёк. Войди снова.',
    missing:'Комната не найдена. Проверь код или создай новый стол.',full:'Оба места уже заняты.',
    stale:'Раздача изменилась. Проверь свой ход.',busy:'Стол занят. Повтори действие.',
    illegal:'Сейчас это действие недоступно.',cooldown:'Подожди немного перед следующим сообщением.',
    server:'Сервер временно недоступен. Попробуй ещё раз.',offline:'Не удалось связаться с сервером. Проверь соединение.'
  };
  const why=e=>messages[e?.code]||messages.offline;
  const packet=x=>{if(inbox.length>80)inbox.shift();inbox.push(x)};
  function tab(mode){
    if(submitting)return;
    registering=mode;
    by('loginMode').setAttribute('aria-pressed',String(!mode));
    by('registerMode').setAttribute('aria-pressed',String(mode));
    by('repeatLabel').hidden=by('registrationNote').hidden=!mode;
    password.autocomplete=mode?'new-password':'current-password';
    repeat.disabled=!mode;repeat.required=mode;repeat.value='';
    enter.textContent=mode?'Создать аккаунт и играть':'Войти и играть';
    error.textContent='';
  }
  by('loginMode').onclick=()=>tab(false);
  by('registerMode').onclick=()=>tab(true);
  if(join){by('invitation').textContent='Приглашение за стол  ·  '+join;by('invitation').hidden=false;}
  function start(){
    password.value='';repeat.value='';form.hidden=true;
    by('play').click();
  }
  guest.onclick=()=>{if(!submitting)start()};
  async function request(method,body,timeout=12000,keepalive=false){
    const abort=new AbortController(),clock=setTimeout(()=>abort.abort(),timeout);
    try{
      const response=await fetch(API+method,{
        method:'POST',mode:'cors',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({...body,token:session}),
        signal:abort.signal,keepalive
      });
      const data=await response.json();
      if(!response.ok||data.error){
        if(data.error==='auth'&&session){
          session='';account='';generation++;
          if(room)clearTimeout(room.timer);room=null;packet({t:'expired'});
        }
        throw {code:data.error||'server'};
      }
      return data;
    }finally{clearTimeout(clock)}
  }
  async function proofFor(name,pass){
    const encoder=new TextEncoder();
    const material=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveBits']);
    const salt=encoder.encode('Royal Poker / login / v1 / '+name.toLowerCase());
    const value=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,256);
    return Array.from(new Uint8Array(value),v=>v.toString(16).padStart(2,'0')).join('');
  }
  form.addEventListener('submit',async ev=>{
    ev.preventDefault();
    if(submitting)return;
    const name=nick.value.trim().normalize('NFC');
    if(!/^[A-Za-zА-Яа-яЁё0-9_-]{3,16}$/u.test(name)){error.textContent=messages.format;return}
    if(registering&&repeat.value!==password.value){error.textContent='Пароли не совпадают.';repeat.focus();return}
    submitting=true;error.textContent='';
    for(const b of form.querySelectorAll('button'))b.disabled=true;
    nick.readOnly=password.readOnly=repeat.readOnly=true;
    enter.textContent=registering?'Создаём аккаунт…':'Входим…';
    try{
      const proof=await proofFor(name,password.value);
      const data=await request(registering?'register':'login',{nick:name,proof},21000);
      if(!data.token||!data.nick)throw {code:'server'};
      session=data.token;account=data.nick;start();
    }catch(e){
      error.textContent=why(e);submitting=false;
      for(const b of form.querySelectorAll('button'))b.disabled=false;
      nick.readOnly=password.readOnly=repeat.readOnly=false;
      enter.textContent=registering?'Создать аккаунт и играть':'Войти и играть';
    }
  });
  function schedule(r,ms){
    if(room!==r||r.busy)return;
    clearTimeout(r.timer);r.timer=setTimeout(()=>pump(r),ms);
  }
  function accept(r,d){
    if(room!==r)return;
    if(d.closed){clearTimeout(r.timer);room=null;packet({t:'closed'});return}
    r.change=d.change;r.seq=d.seq;
    if(d.state)r.you=d.state.you;
    // Do not overwrite the immediate local pose with a reply sent before the click.
    if(Array.isArray(d.raised)){
      if(r.wanted!==null&&r.wanted===d.raised[r.you])r.wanted=null;
      d.raised.forEach((on,seat)=>{
        const held=seat===r.you&&r.wanted!==null?r.wanted:on;
        if(d.state){
          const p=d.state.players[seat];
          if(p?.name)p.finger=held;
        }else if(r.raised[seat]!==held){
          packet({t:'gesture',seat,kind:8,on:held});
        }
        r.raised[seat]=held;
      });
    }
    if(d.state){
      const g=d.state.game;
      if(g?.hand!==r.hand||!g||g.phase!=='play'||g.reveal||g.seats[d.state.you].folded){
        if(r.pose.looking){r.pose.looking=false;r.dirty=true;}
      }
      r.hand=g?.hand||0;r.inGame=!!g;
      packet(d.state);
    }
    if(d.pose){
      if(d.pose.stamp!==r.lastStamp){r.lastStamp=d.pose.stamp;packet(d.pose);}
      if(d.pose.looking!==r.looking||d.state){
        r.looking=d.pose.looking;packet({t:'peek',seat:d.pose.seat,on:r.looking});
      }
    }else if(r.looking){r.looking=false;packet({t:'peek',seat:r.other,on:false});}
    if(d.state)r.other=1-d.state.you;
    for(const evt of d.events||[]){
      if(evt.t==='gesture'&&evt.kind===8&&d.raised)continue;
      packet(evt);
    }
    if(d.notice&&d.notice!=='cooldown')packet({t:'notice',text:messages[d.notice]||messages.server});
  }
  async function pump(r){
    if(room!==r||r.busy)return;
    r.busy=true;
    const action=r.queue.shift()||(r.wanted===null?undefined:{t:'gesture',kind:8,on:r.wanted});
    const pose=r.dirty?{...r.pose}:undefined;
    r.dirty=false;
    try{
      const d=await request('sync',{code:r.code,change:r.change,hand:r.hand,seq:r.seq,action,pose},7500);
      if(room!==r)return;
      r.failures=0;accept(r,d);
    }catch(e){
      if(room!==r)return;
      if(e.code==='missing'){room=null;packet({t:'closed'});return}
      r.failures++;r.dirty=true;
      // Only resync the view after transport errors. Never replay a bet blindly.
      r.change=-1;
      if(action||r.failures===3)packet({t:'notice',text:why(e)});
    }finally{
      r.busy=false;
      if(room===r)schedule(r,r.failures?Math.min(r.failures*800,6000):r.queue.length||r.wanted!==null?0:r.dirty?48:document.hidden?2200:r.inGame?460:880);
    }
  }
  async function openRoom(raw){
    const mine=++generation,p=JSON.parse(raw);
    try{
      const d=await request(p.code?'join':'create',p,16000);
      if(mine!==generation){
        if(session&&d.code&&!d.closed)request('sync',{code:d.code,action:{t:'leave'}}).catch(()=>{});
        return;
      }
      if(d.closed){packet({t:'closed'});return;}
      const r=room={code:d.code,change:-1,hand:0,seq:0,queue:[],pose:{yaw:0,pitch:0,looking:false},dirty:false,
        lastStamp:0,looking:false,raised:[false,false],wanted:null,you:-1,failures:0,inGame:false,busy:false};
      if(join)history.replaceState(null,'',location.pathname+location.search);
      accept(r,d);schedule(r,500);
    }catch(e){if(mine===generation)packet({t:'join_failed',text:why(e)})}
  }
  function sendPacket(raw){
    const r=room;if(!r)return;
    const action=JSON.parse(raw);
    if(action.t==='pose'||action.t==='peek'){
      if(action.t==='pose'){r.pose.yaw=action.yaw;r.pose.pitch=action.pitch;}
      else r.pose.looking=!!action.on;
      r.dirty=true;schedule(r,r.queue.length?0:25);return;
    }
    if(action.t==='gesture'&&action.kind===8){
      r.wanted=!!action.on;
      r.raised[r.you]=r.wanted;
      schedule(r,0);return;
    }
    if(r.queue.length<10)r.queue.push(action);
    schedule(r,0);
  }
  function leaveRoom(){
    generation++;
    const r=room;room=null;
    inbox=inbox.filter(p=>p.t==='ranking'||p.t==='expired');
    if(r){
      clearTimeout(r.timer);
      if(session)request('sync',{code:r.code,change:r.change,action:{t:'leave'}},8000,true).catch(()=>{});
    }
  }
  async function requestRanking(metric,offset){
    const id=++rankRequest;
    try{
      const d=await request('rank',{metric,offset});
      if(id===rankRequest)packet({t:'ranking',...d});
    }catch(e){if(id===rankRequest)packet({t:'ranking',metric,offset,rows:[],error:why(e)})}
  }
  async function returnToLogin(){
    leaveRoom();
    if(session)try{await request('logout',{},4000,true)}catch{}
    session='';account='';location.reload();
  }
  window.RoyalClub=Object.freeze({
    accountName:()=>account,getRoom:()=>join,receivePackets(){if(!inbox.length)return '';const list=inbox;inbox=[];return JSON.stringify(list)},
    sendPacket,openRoom,leaveRoom,requestRanking,returnToLogin
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&room)schedule(room,0)});
})();
