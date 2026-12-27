const {spawn}=require('child_process'),WebSocket=require('ws'),assert=require('assert'),Q=require('./questions.json');
const srv=spawn('node',['server.js'],{env:{...process.env,PORT:3111}});const wait=ms=>new Promise(r=>setTimeout(r,ms));
const client=first=>new Promise(res=>{const c={log:[]};c.ws=new WebSocket('ws://localhost:3111');c.tx=m=>c.ws.send(JSON.stringify(m));c.ws.on('open',()=>{c.tx(first);res(c)});c.ws.on('message',d=>{const m=JSON.parse(d);c.log.push(m);if(m.t==='joined')c.me=m;if(m.t==='state')c.s=m;if(m.t==='q'&&c.auto){c.tx({t:'ans',i:m.i,a:Q.find(q=>q[0]===m.q)[c.auto]})}})});
(async()=>{await wait(500);const h=await client({t:'create',name:'P0'});await wait(200);const code=h.me.code,cs=[h];
for(let i=1;i<8;i++)cs.push(await client({t:'join',code,name:'P'+i}));await wait(300);assert.equal(h.s.players.length,8);console.log('ok 8 players joined');
const x=await client({t:'join',code,name:'P9'});await wait(200);assert.equal(x.log[0].e,'Room is full');console.log('ok 9th rejected');
cs[0].auto=1;cs[1].auto=2;h.tx({t:'start'});await wait(7300);
const me=(c)=>h.s.players.find(q=>q.id===c.me.id);
const before=me(cs[2]).x;cs[2].tx({t:'pos',x:before+20,y:me(cs[2]).y});await wait(300);assert(cs[7].s.players.find(q=>q.id===cs[2].me.id).x!==before);console.log('ok positions sync');
for(let i=0;i<120&&!cs[0].log.some(m=>m.t==='res');i++){const a=me(cs[0]),b=me(cs[1]);cs[0].tx({t:'pos',x:b.x,y:b.y});await wait(100)}
await wait(300);const res=c=>c.log.find(m=>m.t==='res');assert(res(cs[0]),'no duel');console.log('ok duel finished, result',res(cs[0]).win,res(cs[1])?.win);
cs[3].ws.close();await wait(300);assert.equal(me(cs[3]).on,false);const back=await client({t:'rejoin',code,token:cs[3].me.token});await wait(300);assert.equal(me(cs[3]).on,true);console.log('ok reconnect');
assert(h.s.zone<1000);console.log('ok zone shrinking',Math.round(h.s.zone));
[...cs.slice(1),back].forEach(c=>c.ws.close());await wait(21000);assert.equal(h.s.phase,'over');assert.equal(h.s.winner,h.me.id);console.log('ok victory');srv.kill();process.exit(0)})().catch(e=>{console.error(e.message);srv.kill();process.exit(1)});
