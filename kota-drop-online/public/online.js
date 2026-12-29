let me2=null;try{me2=JSON.parse(sessionStorage.getItem('acct'))}catch(e){}
const keep=a=>{me2=a;try{a?sessionStorage.setItem('acct',JSON.stringify(a)):sessionStorage.removeItem('acct')}catch(e){}};
let net=null,my=null,S=null,sess=null,sentAt=0,paid=false;const others=new Map(),local={update,menu,friends,nameOf};
const tx=m=>net?.readyState===1&&net.send(JSON.stringify(m));
function connect(first){net=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host);net.onopen=()=>tx(first);net.onmessage=e=>on(JSON.parse(e.data));
net.onclose=()=>{if(!sess&&$('er'))lobby('Could not reach the server. Try again.');if(sess){$('a').textContent='Reconnecting…';setTimeout(()=>sess&&connect({t:'rejoin',...sess}),1500)}}}
function leave(){sess=null;if(net){net.onclose=null;net.close()}net=S=null;others.clear();$('pl').textContent='';update=local.update;friends=local.friends;nameOf=local.nameOf}
menu=function(){leave();local.menu();const b=document.createElement('button');b.textContent='🌐 Play online with friends';b.onclick=()=>me2?lobby():loginPage();box.append(b)};
function loginPage(msg,signup){leave();st='menu';show(`<h1>${signup?'Sign up':'Log in'}</h1><label>Username<input id='us' maxlength='14' autocomplete='username' style='width:100%;font:inherit;padding:8px;user-select:text'></label><label>Password<input id='pw' type='password' maxlength='72' autocomplete='${signup?'new-password':'current-password'}' style='width:100%;font:inherit;padding:8px;user-select:text'></label><label><input type='checkbox' id='see'> Show password</label><p id='er' role='alert'></p>`,[[signup?'Create account':'Log in',()=>{const m={t:signup?'signup':'login',user:$('us').value,pass:$('pw').value};leave();$('er').textContent='Please wait…';connect(m)}],[signup?'I already have an account':'New here? Sign up',()=>loginPage('',!signup)],["Back",menu]]);$('see').onchange=()=>$('pw').type=$('see').checked?'text':'password';$('er').textContent=msg||''}
function lobby(msg){st='menu';show("<h1>Online</h1><p id='as'></p><input id='cd' maxlength='5' placeholder='Room code'><p id='er' role='alert'></p>",[["Create room",()=>go('create')],["Join room",()=>go('join')],["Log out",()=>{keep(null);loginPage()}],["Back",menu]]);$('as').textContent='Logged in as '+me2.user;$('er').textContent=msg||''}
function go(t){const m={t,auth:me2.token,code:$('cd').value.trim()};if(t==='join'&&!m.code)return $('er').textContent='Type the room code first.';leave();$('er').textContent='Connecting… this can take a minute if the server was asleep.';box.querySelectorAll('button').forEach(b=>{if(b.textContent!=='Back')b.disabled=true});connect(m)}
function on(m){if(m.t==='autherror'){const up=$('pw')?.autocomplete==='new-password';keep(null);return loginPage(m.e,up)}
if(m.t==='auth'){keep({user:m.user,token:m.token});leave();return lobby()}
if(m.t==='error'){leave();return lobby(m.e)}
if(m.t==='joined'){my=m.id;sess={code:m.code,token:m.token};begin(m.x,m.y);st='wait';update=netUpdate;friends=()=>[...others.values()];nameOf=q=>q.name}
if(m.t==='spawn'){begin(m.x,m.y);st='drop';paid=false;box.hidden=true}
if(m.t==='q'){st='quiz';keys={};touch=null;const end=Date.now()+15000;show("<p id='h'></p><p id='tm'></p><p><b id='qq'></b></p>",m.o.map(o=>[o,()=>{tx({t:'ans',i:m.i,a:o});box.querySelectorAll('button').forEach(b=>b.disabled=true)}]));$('h').textContent=`Duel with ${m.vs}. Question ${m.i+1} of 3. Score ${m.score}`;$('qq').textContent=m.q;const beat=()=>$('tm').textContent='⏱ '+Math.max(0,Math.ceil((end-Date.now())/1000))+' s';tick=setInterval(beat,200);beat()}
if(m.t==='res'){if(m.win)addRP(10);show(`<p>${m.win===null?'Draw.':m.win?'You won and took their notes. +10 RP.':'You lost your notes and 34 focus.'}</p>`,[["Continue",()=>{box.hidden=true}]]);st='play';setTimeout(()=>{if(st==='play')box.hidden=true},2500)}
if(m.t==='state')apply(m)}
function begin(x,y){p={x,y,n:0,f:100,h:1,safe:0};bots=[];shots=[];notes=[];others.clear();zone=1000;yaw=0;pit=.7;dist=400;keys={};touch=null}
function apply(m){const was=S?.phase;S=m;zone=m.zone;const ids=new Set();
for(const q of m.players){if(q.id===my){p.n=q.n;p.f=Math.round(q.f);if(m.phase==='play'){if(Math.hypot(p.x-q.x,p.y-q.y)>120){p.x=q.x;p.y=q.y}if(!q.alive&&st!=='out'){st='out';show("<p>You are out. You’re now watching the others.</p>",[["Watch",()=>box.hidden=true],["Leave room",menu]])}}continue}
if(!q.alive&&m.phase==='play')continue;ids.add(q.id);const o=others.get(q.id)||{peer:'n'+q.id,presence:{x:q.x,y:q.y}};o.name=q.name+(q.on?'':' (offline)');o.to=q;o.presence.n=q.n;others.set(q.id,o)}
for(const k of others.keys())if(!ids.has(k))others.delete(k);
notes=m.notes.map(n=>notes.find(o=>o.id===n.id&&o.x===n.x)||n);
$('pl').textContent='';m.players.forEach(q=>{const d=document.createElement('div');d.textContent=`${q.alive?'●':'✖'} ${q.name}${q.id===m.host?' ★':''} · ${q.n}${q.on?'':' (offline)'}`;$('pl').append(d)});
if(m.phase==='lobby'){const key=m.players.length+':'+m.host;if($('rc')?.dataset.k!==key){show(`<h1 id='rc'>${m.code}</h1><p>Share this room code. ${m.players.length}/8 joined. Host starts with 2 or more.</p><p id='er'></p>`,[...(m.host===my?[["Start match",()=>tx({t:'start'})]]:[]),["Leave room",menu]]);$('rc').dataset.k=key}}
if(m.phase==='over'&&was!=='over'){const w=m.players.find(q=>q.id===m.winner);if(m.winner===my&&!paid){addRP(100);paid=true}st='end';show("<h1 id='w'></h1><p id='er'></p>",[...(m.host===my?[["Rematch",()=>tx({t:'start'})]]:[]),["Leave room",menu]]);$('w').textContent=m.winner===my?'🏆 Victory!':(w?w.name:'Nobody')+' wins'}}
function netUpdate(dt){for(const o of others.values()){const k=Math.min(1,dt*12);o.presence.x+=(o.to.x-o.presence.x)*k;o.presence.y+=(o.to.y-o.presence.y)*k}
if(st==='drop'){p.h-=dt/4;if(p.h<=0){st='play';push(p)}}else if(st==='play'){move(dt,190);push(p)}else return;
if((sentAt+=dt)>.066){sentAt=0;tx({t:'pos',x:p.x,y:p.y})}}
$('home').onclick=()=>menu();menu();
