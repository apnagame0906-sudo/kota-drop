import WebSocket from 'ws';
const url=process.env.URL??'ws://localhost:3000', wait=ms=>new Promise(r=>setTimeout(r,ms));
async function client(){const ws=new WebSocket(url),log=[];ws.on('message',d=>log.push(JSON.parse(d)));await new Promise(r=>ws.on('open',r));
 return{ws,log,async say(m){ws.send(JSON.stringify(m));await wait(250)},last:t=>log.findLast(m=>m.type===t)}}
const check=(ok,n)=>{console.log(ok?'PASS':'FAIL',n);if(!ok)process.exitCode=1};
const a=await client(),b=await client(),id=Date.now()%1e8;
await a.say({type:'register',name:'a'+id,pass:'password123'});await b.say({type:'register',name:'b'+id,pass:'password123'});
await a.say({type:'create'});const code=a.last('roster').code;
await b.say({type:'join',code:'WRONG'});check(b.last('error'),'bad room code rejected');
await b.say({type:'join',code});check(a.last('roster').players.length===2,'two players share a room');
const me=a.last('roster').players[0];await a.say({type:'move',x:me.x,y:0,z:2.5,r:0});check(b.last('move')?.z===2.5,'movement syncs');
await a.say({type:'move',x:0,y:0,z:-8,r:0});check(a.last('snap'),'teleport rejected');
let z=2.5,x=me.x;while(z>-3||x!==0){z=Math.max(-3,z-1);x-=Math.sign(x);await a.say({type:'move',x,y:0,z,r:0})}
for(const choice of[1,0,2,2])await a.say({type:'answer',choice});
check(a.last('state').money===2000&&a.log.filter(m=>m.type==='paid').length===1,'mission pays exactly once');
b.ws.close();await wait(300);check(a.last('roster').players.length===1,'disconnect handled');
a.ws.close();
