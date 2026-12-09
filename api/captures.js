// API partagée des captures du Nuzlocke (fonction serverless Vercel).
// Stockage : base Redis (Upstash) connectée au projet Vercel, onglet Storage.
// Vercel ajoute alors KV_REST_API_URL / KV_REST_API_TOKEN (ou UPSTASH_REDIS_REST_*).
//   GET    /api/captures           -> { caps: { id: capture } }
//   PUT    /api/captures           corps { id, zone, player, dex, nick, status, at, team }
//   DELETE /api/captures?id=...
const KEY = 'nzp:captures';
const MAX = 2000;
const ID_RE = /^[a-z0-9]{6,40}$/;
const ZONE_RE = /^[a-z0-9-]{2,40}$/;
const PLAYERS = ['instant-gaming', 'cc', 'purple-yamato'];
const STATUS = ['vivant', 'mort', 'rate'];

// Les variables peuvent avoir un préfixe choisi à la connexion (ex. STORAGE_KV_REST_API_URL).
function envVar(suffix) {
  const env = process.env;
  if (env[suffix]) return env[suffix];
  const k = Object.keys(env).find(n => n.endsWith('_' + suffix));
  return k ? env[k] : '';
}

async function redis(cmd) {
  const url = envVar('KV_REST_API_URL') || envVar('UPSTASH_REDIS_REST_URL');
  const token = envVar('KV_REST_API_TOKEN') || envVar('UPSTASH_REDIS_REST_TOKEN');
  if (!url || !token) {
    const e = new Error('no-store');
    e.code = 'no-store';
    throw e;
  }
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `redis ${r.status}`);
  return j.result;
}

function clean(b) {
  if (!b || typeof b !== 'object') return null;
  const c = {
    zone: String(b.zone || ''),
    player: String(b.player || ''),
    dex: Number(b.dex),
    nick: String(b.nick || '').slice(0, 24),
    status: String(b.status || ''),
    at: Number(b.at) || Date.now(),
    team: b.team === true,
  };
  if (!ZONE_RE.test(c.zone) || !PLAYERS.includes(c.player) || !STATUS.includes(c.status)) return null;
  if (!Number.isInteger(c.dex) || c.dex < 0 || c.dex > 493) return null;
  return c;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const flat = (await redis(['HGETALL', KEY])) || [];
      const caps = {};
      for (let i = 0; i + 1 < flat.length; i += 2) {
        try { caps[flat[i]] = JSON.parse(flat[i + 1]); } catch (e) { /* entrée illisible ignorée */ }
      }
      return res.status(200).json({ caps });
    }
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch (e) { body = null; }
    }
    if (req.method === 'PUT') {
      const id = String((body && body.id) || '');
      const c = clean(body);
      if (!ID_RE.test(id) || !c) return res.status(400).json({ error: 'invalid' });
      if ((await redis(['HLEN', KEY])) >= MAX && !(await redis(['HEXISTS', KEY, id]))) {
        return res.status(507).json({ error: 'full' });
      }
      await redis(['HSET', KEY, id, JSON.stringify(c)]);
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      const id = String((req.query && req.query.id) || '');
      if (!ID_RE.test(id)) return res.status(400).json({ error: 'invalid' });
      await redis(['HDEL', KEY, id]);
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', 'GET, PUT, DELETE');
    return res.status(405).json({ error: 'method' });
  } catch (e) {
    if (e.code === 'no-store') {
      // Indique seulement si une base Redis « classique » (REDIS_URL, sans API REST) est branchée.
      const tcpOnly = Object.keys(process.env).some(n => /REDIS_URL$/.test(n) && !/REST/.test(n));
      return res.status(503).json({ error: 'no-store', redisUrlOnly: tcpOnly });
    }
    return res.status(502).json({ error: 'store' });
  }
};
