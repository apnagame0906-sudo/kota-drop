const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws');
const Q=require('./questions.json'),rooms=new Map(),R=()=>80+Math.random()*1240,dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const files={'/':'public/index.html','/online.js':'public/online.js','/three/build/three.min.js':'node_modules/three/build/three.min.js','/three/examples/js/objects/Reflector.js':'node_modules/three/examples/js/objects/Reflector.js'};
const server=http.createServer((q,s)=>{const f=files[q.url.split('?')[0]];if(!f){s.writeHead(404);return s.end()}s.writeHead(200,{'content-type':f.endsWith('js')?'text/javascript':'text/html; charset=utf-8'});fs.createReadStream(path.join(__dirname,f)).pipe(s)});
const send=(p,m)=>p.ws?.readyState===1&&p.ws.send(JSON.stringify(m));
const view=r=>({t:'state',code:r.code,phase:r.phase,host:r.host,zone:r.zone,notes:r.notes,winner:r.winner,players:[...r.players.values()].map(p=>({id:p.id,name:p.name,x:p.x,y:p.y,n:p.n,f:p.f,alive:p.alive,on:!!p.ws}))});
const all=r=>{const m=view(r);r.players.forEach(p=>send(p,m))};
function start(r){r.phase='play';r.t0=Date.now();r.zone=1000;r.winner=null;r.duels=new Set();r.notes=Array.from({length:28},(_,id)=>({id,x:R(),y:R()}));
r.players.forEach(p=>Object.assign(p,{x:R(),y:R(),n:0,f:100,alive:true,duel:null,safe:Date.now()+7000,last:Date.now()}));r.players.forEach(p=>send(p,{t:'spawn',x:p.x,y:p.y}))}
function ask(d){d.q=Q[Math.random()*Q.length|0];d.o=d.q.slice(1).sort(()=>Math.random()-.5);d.ans=new Map();d.end=Date.now()+15000;d.ps.forEach(p=>send(p,{t:'q',i:d.i,q:d.q[0],o:d.o,vs:d.ps.find(x=>x!==p).name,score:d.score.get(p)}))}
function step(r,d){d.ps.forEach(p=>{if(d.ans.get(p)===d.q[1])d.score.set(p,d.score.get(p)+1)});if(++d.i<3)return ask(d);finish(r,d)}
function finish(r,d,quit){r.duels.delete(d);const[a,b]=d.ps,sa=d.score.get(a),sb=d.score.get(b);let w=quit?d.ps.find(p=>p!==quit):sa>sb?a:sb>sa?b:null;
if(w){const l=w===a?b:a;w.n+=l.n;l.n=0;l.f-=34}d.ps.forEach(p=>{p.duel=null;p.safe=Date.now()+5000;send(p,{t:'res',win:w?w===p:null})})}
function tick(r){const now=Date.now();if(r.phase!=='play')return;const el=(now-r.t0)/1000;r.zone=Math.max(170,1000-Math.max(0,el-4)*11);
for(const p of r.players.values()){if(!p.ws&&now-p.gone>20000)p.alive=false;if(!p.alive)continue;
if(el>4&&!p.duel&&dist(p,{x:700,y:700})>r.zone)p.f-=1;
r.notes=r.notes.filter(n=>{if(el>4&&dist(n,p)<30){p.n++;p.f=Math.min(100,p.f+5);return false}return true});if(p.f<=0)p.alive=false}
for(const d of r.duels){const dead=d.ps.find(p=>!p.alive);if(dead)finish(r,d,dead);else if(now>d.end||d.ans.size===2)step(r,d)}
const free=[...r.players.values()].filter(p=>p.alive&&p.ws&&!p.duel&&now>p.safe);
for(const a of free)for(const b of free)if(a!==b&&!a.duel&&!b.duel&&dist(a,b)<50){const d={ps:[a,b],i:0,score:new Map([[a,0],[b,0]])};a.duel=b.duel=d;r.duels.add(d);ask(d)}
const live=[...r.players.values()].filter(p=>p.alive);
if(live.length<=1||el>180){r.phase='over';r.duels.clear();r.winner=live.sort((a,b)=>b.n-a.n||b.f-a.f)[0]?.id??null}}
setInterval(()=>rooms.forEach(r=>{tick(r);all(r);if([...r.players.values()].every(p=>!p.ws&&Date.now()-p.gone>60000))rooms.delete(r.code)}),100);
const crypto=require('crypto'),sessions=new Map(),mem=new Map(),tries=new Map(),URL_=process.env.UPSTASH_REDIS_REST_URL,KEY=process.env.UPSTASH_REDIS_REST_TOKEN;
async function db(...cmd){const res=await fetch(URL_,{method:'POST',headers:{authorization:'Bearer '+KEY},body:JSON.stringify(cmd)});const j=await res.json();if(!res.ok||j.error)throw Error('database');return j.result}
const getUser=async k=>URL_?JSON.parse(await db('HGET','users',k)||'null'):mem.get(k);
const addUser=async(k,v)=>URL_?await db('HSETNX','users',k,JSON.stringify(v))===1:mem.has(k)?false:!!mem.set(k,v);
const hash=(pw,salt)=>new Promise((ok,no)=>crypto.scrypt(pw,salt,32,(e,h)=>e?no(e):ok(h)));
const pending=new Map(),BREVO=process.env.BREVO_API_KEY,FROM=process.env.MAIL_FROM;
async function mail(to,code){if(!BREVO)return console.log('VERIFY CODE for '+to+': '+code);
const r=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':BREVO,'content-type':'application/json'},body:JSON.stringify({sender:{name:'Kota Drop',email:FROM},to:[{email:to}],subject:'Your Kota Drop code',textContent:'Your code is '+code+'. It expires in 10 minutes. If you did not ask for it, ignore this email.'})});if(!r.ok)throw Error('mail '+r.status)}
const login=u=>{const token=crypto.randomUUID();sessions.set(token,u.user);return{t:'auth',user:u.user,token}},no=e=>({t:'autherror',e});
async function auth(m,ip){if(m.t==='me'){const user=sessions.get(m.auth);return user?{t:'auth',user,token:m.auth}:no('Please log in.')}
const now=Date.now(),t=tries.get(ip)||{n:0,at:now};if(now-t.at>60000){t.n=0;t.at=now}tries.set(ip,t);if(++t.n>60)return no('Too many tries. Wait a minute.');
const email=String(m.email||'').trim().toLowerCase(),pw=String(m.pass||''),user=String(m.user||'').trim();
if(m.t==='verify'){const p=pending.get(email);if(!p||now>p.exp||++p.tries>5){pending.delete(email);return no('Code expired. Sign up again.')}
if(String(m.code||'').trim()!==p.code)return no('Wrong code');pending.delete(email);
if(!await addUser('n:'+p.user.toLowerCase(),{email}))return no('That username is taken. Sign up again.');
if(!await addUser('e:'+email,{user:p.user,salt:p.salt,hash:p.hash}))return no('That email already has an account. Log in.');return login(p)}
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>100)return no('Enter a valid email address');
if(pw.length<6||pw.length>72)return no('Password: 6 to 72 characters');
const u=await getUser('e:'+email);
if(m.t==='login')return u&&crypto.timingSafeEqual(await hash(pw,u.salt),Buffer.from(u.hash,'hex'))?login(u):no('Wrong email or password');
if(!/^[A-Za-z0-9_]{3,14}$/.test(user))return no('Username: 3 to 14 letters, numbers or _');
if(u)return no('That email already has an account. Log in.');
if(await getUser('n:'+user.toLowerCase()))return no('That username is taken');
if(now-(pending.get(email)?.sent||0)<60000)return no('Wait a minute before asking for another code.');
const salt=crypto.randomBytes(16).toString('hex'),code=String(crypto.randomInt(100000,1000000));
pending.set(email,{user,salt,hash:(await hash(pw,salt)).toString('hex'),code,exp:now+600000,sent:now,tries:0});
try{await mail(email,code)}catch(e){console.error(e.message);pending.delete(email);return no('Could not send the email. Try again later.')}
return{t:'code'}}
let next=1;new WebSocketServer({server,maxPayload:2000}).on('connection',(ws,req)=>{let r,p;const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').pop().trim();
ws.on('message',raw=>{let m;try{m=JSON.parse(raw)}catch{return}if(!m)return;const fail=e=>ws.send(JSON.stringify({t:'error',e}));
if(!p){if(['signup','login','verify','me'].includes(m.t))return auth(m,ip).then(a=>ws.send(JSON.stringify(a))).catch(()=>ws.send(JSON.stringify(no('Accounts are unavailable. Try again.'))));
const name=sessions.get(m.auth);if(!name&&m.t!=='rejoin')return ws.send(JSON.stringify({t:'autherror',e:'Please log in.'}));
if(m.t==='create'){const code=Math.random().toString(36).slice(2,7).toUpperCase();r={code,players:new Map(),phase:'lobby',notes:[],duels:new Set(),zone:1000};rooms.set(code,r)}
else{r=rooms.get(String(m.code||'').toUpperCase());if(!r)return fail('Room not found')}
if(m.t==='rejoin'){p=[...r.players.values()].find(x=>x.token===m.token);if(!p)return fail('Session expired');p.ws?.close();p.ws=ws;if(p.duel)send(p,{t:'q',i:p.duel.i,q:p.duel.q[0],o:p.duel.o,vs:'your rival',score:p.duel.score.get(p)})}
else if(m.t==='create'||m.t==='join'){if(r.phase==='play')return fail('Match already running');if(r.players.size>=8)return fail('Room is full');
if([...r.players.values()].some(x=>x.name.toLowerCase()===name.toLowerCase()))return fail('That name is taken');
p={id:next++,token:require('crypto').randomUUID(),name,ws,x:700,y:700,n:0,f:100,alive:true};r.players.set(p.id,p);r.host??=p.id}else return;
send(p,{t:'joined',id:p.id,token:p.token,code:r.code,x:p.x,y:p.y});return all(r)}
if(p.ws!==ws)return;
if(m.t==='start'&&p.id===r.host&&r.phase!=='play'){if([...r.players.values()].filter(x=>x.ws).length<2)return fail('Need at least 2 players');r.players.forEach(x=>{if(!x.ws)r.players.delete(x.id)});start(r)}
if(m.t==='pos'&&r.phase==='play'&&p.alive&&!p.duel&&Number.isFinite(m.x)&&Number.isFinite(m.y)){const now=Date.now(),max=300*Math.min(1,(now-p.last)/1000)+15,dx=m.x-p.x,dy=m.y-p.y,k=Math.min(1,max/(Math.hypot(dx,dy)||1));p.x=Math.max(0,Math.min(1400,p.x+dx*k));p.y=Math.max(0,Math.min(1400,p.y+dy*k));p.last=now}
if(m.t==='ans'&&p.duel&&m.i===p.duel.i&&!p.duel.ans.has(p))p.duel.ans.set(p,m.a)});
ws.on('close',()=>{if(!p||p.ws!==ws)return;p.ws=null;p.gone=Date.now();if(r.phase==='lobby')r.players.delete(p.id);if(r.host===p.id)r.host=[...r.players.values()].find(x=>x.ws)?.id??null;all(r)})});
server.listen(process.env.PORT||3000,()=>console.log('Kota Drop on http://localhost:'+(process.env.PORT||3000)));
