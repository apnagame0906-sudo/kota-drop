import http from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes, randomInt, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import pg from 'pg';

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
await db.query(`
CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, pass TEXT NOT NULL,
  money INT NOT NULL DEFAULT 500 CHECK(money>=0), reputation INT NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INT REFERENCES users, expires TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS missions(user_id INT PRIMARY KEY REFERENCES users, step INT NOT NULL DEFAULT 0, mistakes INT NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS transactions(id SERIAL PRIMARY KEY, user_id INT REFERENCES users, kind TEXT, amount INT, UNIQUE(user_id,kind));`);

// answers stay on the server
const STEPS = [
  { q: 'The module does not read the song. What do you do to the SD card?', o: ['Format it as NTFS', 'Format it as FAT32 and add mp3/0001.mp3', 'Rename the card'], a: 1 },
  { q: 'Serial commands are noisy. What goes on the RX line?', o: ['A 1 kΩ resistor in series', 'A direct 12 V feed', 'A second speaker'], a: 0 },
  { q: 'Where does the small speaker connect?', o: ['VCC and GND', 'TX and RX', 'SPK_1 and SPK_2'], a: 2 },
];
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
type P = WebSocket & { uid?: number; name?: string; room?: string; x: number; z: number; y: number; r: number; t: number; hits: number[] };
const rooms = new Map<string, Set<P>>();
const attempts = new Map<string, number>();
setInterval(() => attempts.clear(), 60000);

const send = (w: WebSocket, m: object) => w.readyState === 1 && w.send(JSON.stringify(m));
const cast = (code: string, m: object) => rooms.get(code)?.forEach(p => send(p, m));
const roster = (code: string) => cast(code, { type: 'roster', code, players: [...rooms.get(code) ?? []].map(p => ({ id: p.uid, name: p.name, x: p.x, y: p.y, z: p.z, r: p.r })) });
function leave(p: P) {
  const set = p.room ? rooms.get(p.room) : undefined;
  if (!set) return;
  set.delete(p);
  set.size ? roster(p.room!) : rooms.delete(p.room!);
  p.room = undefined;
}
async function state(p: P) {
  const u = (await db.query('SELECT money,reputation,step FROM users JOIN missions ON user_id=id WHERE id=$1', [p.uid])).rows[0];
  const s = STEPS[u.step];
  send(p, { type: 'state', ...u, task: s ? { q: s.q, o: s.o } : null });
}

async function handle(p: P, m: any, ip: string, wss: WebSocketServer) {
  if (m.type === 'register' || m.type === 'login' || m.type === 'resume') {
    const n = (attempts.get(ip) ?? 0) + 1; attempts.set(ip, n);
    if (n > 20) throw new Error('Too many attempts. Wait a minute.');
    let user: any, token = String(m.token ?? '');
    if (m.type === 'resume') {
      user = (await db.query('SELECT u.id,u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE token=$1 AND expires>now()', [sha(token)])).rows[0];
      if (!user) return send(p, { type: 'expired' });
    } else {
      const name = String(m.name ?? ''), pass = String(m.pass ?? '');
      if (!/^\w{3,16}$/.test(name) || pass.length < 8 || pass.length > 100) throw new Error('Username: 3–16 letters or numbers. Password: at least 8 characters.');
      if (m.type === 'register') {
        const salt = randomBytes(16).toString('hex');
        const r = await db.query(`WITH u AS (INSERT INTO users(name,pass) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id,name),
          x AS (INSERT INTO missions(user_id) SELECT id FROM u) SELECT * FROM u`, [name, salt + ':' + scryptSync(pass, salt, 32).toString('hex')]);
        user = r.rows[0];
        if (!user) throw new Error('That username is taken.');
      } else {
        user = (await db.query('SELECT * FROM users WHERE name=$1', [name])).rows[0];
        const [salt, hash] = user?.pass.split(':') ?? [];
        if (!user || !timingSafeEqual(Buffer.from(hash, 'hex'), scryptSync(pass, salt, 32))) throw new Error('Wrong username or password.');
      }
      token = randomBytes(32).toString('hex');
      await db.query(`INSERT INTO sessions VALUES($1,$2,now()+interval '7 days')`, [sha(token), user.id]);
    }
    for (const o of wss.clients as Set<P>) if (o !== p && o.uid === user.id) { send(o, { type: 'replaced' }); leave(o); o.uid = undefined; o.close(); }
    p.uid = user.id; p.name = user.name;
    send(p, { type: 'auth', token, id: user.id, name: user.name });
    return state(p);
  }
  if (!p.uid) throw new Error('Log in first.');
  if (m.type === 'create' || m.type === 'join') {
    const code = m.type === 'create' ? randomBytes(4).toString('hex').toUpperCase() : String(m.code ?? '').toUpperCase();
    if (m.type === 'join' && !rooms.has(code)) throw new Error('No room has that code.');
    if (rooms.get(code)?.size! >= 8) throw new Error('That room is full (8 players).');
    leave(p);
    if (!rooms.has(code)) rooms.set(code, new Set());
    Object.assign(p, { room: code, x: randomInt(-3, 4), z: 3, y: 0, r: 0, t: Date.now() });
    rooms.get(code)!.add(p);
    return roster(code);
  }
  if (!p.room) throw new Error('Join a room first.');
  if (m.type === 'move') {
    const { x, y, z, r } = m, now = Date.now();
    if (![x, y, z, r].every(Number.isFinite)) return;
    const max = 9 * Math.min((now - p.t) / 1000, 1) + 0.5;
    if (Math.hypot(x - p.x, z - p.z) > max || Math.abs(x) > 9 || Math.abs(z) > 9 || y < 0 || y > 3)
      return send(p, { type: 'snap', x: p.x, z: p.z });
    Object.assign(p, { x, y, z, r, t: now });
    return cast(p.room, { type: 'move', id: p.uid, x, y, z, r });
  }
  if (m.type === 'chat') {
    const now = Date.now();
    p.hits = p.hits.filter(t => now - t < 5000);
    const text = String(m.text ?? '').trim().slice(0, 140);
    if (!text) return;
    if (p.hits.push(now) > 5) throw new Error('Slow down a little.');
    return cast(p.room, { type: 'chat', name: p.name, text });
  }
  if (m.type === 'answer') {
    if (Math.hypot(p.x, p.z + 4) > 3) throw new Error('Go to the workbench.');
    const step = (await db.query('SELECT step FROM missions WHERE user_id=$1', [p.uid])).rows[0].step;
    if (!STEPS[step]) return;
    if (m.choice !== STEPS[step].a) {
      await db.query('UPDATE missions SET mistakes=mistakes+1 WHERE user_id=$1', [p.uid]);
      throw new Error('That did not fix it. ₹100 comes off the bill.');
    }
    if (step < STEPS.length - 1) await db.query('UPDATE missions SET step=step+1 WHERE user_id=$1 AND step=$2', [p.uid, step]);
    else {
      const paid = await db.query(`WITH m AS (UPDATE missions SET step=step+1 WHERE user_id=$1 AND step=$2 RETURNING mistakes),
        t AS (INSERT INTO transactions(user_id,kind,amount) SELECT $1,'mission1',1500-LEAST(mistakes,5)*100 FROM m RETURNING amount)
        UPDATE users SET money=money+t.amount, reputation=reputation+10 FROM t WHERE id=$1 RETURNING t.amount`, [p.uid, step]);
      if (paid.rows[0]) send(p, { type: 'paid', amount: paid.rows[0].amount });
    }
    return state(p);
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') return res.end('ok');
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(readFileSync(new URL('./public/index.html', import.meta.url)));
});
const wss = new WebSocketServer({ server, maxPayload: 2048 });
wss.on('connection', (ws, req) => {
  const p = ws as P; p.hits = [];
  p.on('message', async raw => {
    try { await handle(p, JSON.parse(String(raw)), req.socket.remoteAddress!, wss); }
    catch (e: any) {
      if (e.code) console.error(e);
      send(p, { type: 'error', text: e.code ? 'Server problem. Try again.' : e.message });
    }
  });
  p.on('close', () => leave(p));
});
server.listen(Number(process.env.PORT ?? 3000), () => console.log('Garage open on', process.env.PORT ?? 3000));
