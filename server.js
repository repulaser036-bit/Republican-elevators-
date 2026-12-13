// Elevator Lobby Online relay server (max 5 players)
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const MAX = 5;
const server = http.createServer((req, res) => res.end('Elevator Lobby server OK'));
const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });
const slots = new Map(); // player number -> socket
const RELAY = new Set(['pos', 'world', 'tap', 'pry', 'reset', 'chat']);

// The host owns elevator positions: lowest-numbered player whose screen is visible
const hostId = () => {
  const ids = [...slots.keys()].sort();
  return ids.find(id => slots.get(id).visible) || ids[0] || 0;
};
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const toPlayers = (msg, except) => slots.forEach(ws => { if (ws !== except) send(ws, msg); });
const status = () => {
  const msg = { t: 'status', count: slots.size, host: hostId() };
  wss.clients.forEach(ws => send(ws, msg)); // menu visitors get the live count too
};

wss.on('connection', ws => {
  ws.alive = true;
  ws.visible = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  send(ws, { t: 'status', count: slots.size, host: hostId() });

  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'join' && !ws.id) {
      const id = [1, 2, 3, 4, 5].find(n => !slots.has(n));
      if (!id || slots.size >= MAX) return send(ws, { t: 'full' });
      ws.id = id;
      slots.set(id, ws);
      send(ws, { t: 'welcome', id });
      toPlayers({ t: 'joined', id }, ws);
      return status();
    }
    if (!ws.id) return;
    if (m.t === 'vis') { ws.visible = !!m.v; return status(); }
    if (!RELAY.has(m.t)) return;
    if (m.t === 'world' && ws.id !== hostId()) return;
    m.id = ws.id;
    if (m.t === 'chat') {
      m.text = String(m.text).slice(0, 120);
      return toPlayers(m); // includes the sender
    }
    toPlayers(m, ws);
  });

  ws.on('close', () => {
    if (!ws.id) return;
    slots.delete(ws.id);
    toPlayers({ t: 'left', id: ws.id });
    status();
  });
});

// Drop dead mobile connections so their slot frees up
setInterval(() => wss.clients.forEach(ws => {
  if (!ws.alive) return ws.terminate();
  ws.alive = false;
  ws.ping();
}), 15000);

server.listen(PORT, () => console.log('Listening on ' + PORT));
