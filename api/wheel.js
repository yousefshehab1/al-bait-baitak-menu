// /api/wheel — lucky wheel settings + spins, server-backed so enabling the
// wheel from the admin dashboard turns it on for every customer.
//   GET  /api/wheel                      -> public settings {enabled, endsAt}
//   POST /api/wheel {action:'spin', phone}                 -> draw a prize
//   POST /api/wheel {action:'adminGet', password}          -> full settings incl. odds
//   POST /api/wheel {action:'adminSave', password, enabled, days, odds}
// Secrets (SHEET_TOKEN, DASHBOARD_PASSWORD, APPS_SCRIPT_URL) live in env vars
// and are never shipped to the browser. Odds and the draw stay server-side.
module.exports = async (req, res) => {
  const token = process.env.SHEET_TOKEN;
  const url = process.env.APPS_SCRIPT_URL;
  if (!token || !url) {
    return res.status(500).json({ ok: false, error: 'server not configured' });
  }
  const callScript = async (payload) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(Object.assign({ token: token }, payload))
    });
    const t = await r.text();
    return JSON.parse(t);
  };
  try {
    if (req.method === 'GET') {
      const data = await callScript({ action: 'wheelSettings' });
      if (!data.ok) return res.status(502).json({ ok: false, error: 'upstream refused' });
      const s = data.settings || {};
      return res.status(200).json({
        ok: true,
        enabled: !!s.enabled,
        endsAt: s.endsAt || null
      });
    }
    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false, error: 'method' });
    }
    const b = (req.body && typeof req.body === 'object') ? req.body : {};
    if (b.action === 'spin') {
      // One spin per 24h per network address, enforced server-side so
      // clearing browser data does not grant another spin. The browser
      // lock stays as a first line; the IP check is the real guard.
      const fwd = req.headers['x-forwarded-for'];
      const ip = (Array.isArray(fwd) ? fwd[0] : String(fwd || ''))
        .split(',')[0].trim() || req.headers['x-real-ip'] || '';
      const data = await callScript({
        action: 'wheelSpin',
        ip: String(ip).slice(0, 64),
        ua: String(req.headers['user-agent'] || '').slice(0, 200)
      });
      return res.status(200).json(data);
    }
    if (b.action === 'adminGet' || b.action === 'adminSave') {
      // Wheel admin has its own password, separate from the dashboard PIN.
      const expected = process.env.WHEEL_PASSWORD || process.env.DASHBOARD_PASSWORD;
      if (!expected) return res.status(500).json({ ok: false, error: 'server not configured' });
      if (b.password !== expected) {
        return res.status(401).json({ ok: false, error: 'wrong password' });
      }
      if (b.action === 'adminGet') {
        const data = await callScript({ action: 'wheelSettings' });
        return res.status(200).json(data);
      }
      const data = await callScript({
        action: 'wheelSaveSettings',
        enabled: !!b.enabled,
        days: Number(b.days) || 3,
        odds: (b.odds && typeof b.odds === 'object') ? b.odds : {}
      });
      return res.status(200).json(data);
    }
    return res.status(400).json({ ok: false, error: 'bad action' });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'upstream failed' });
  }
};
