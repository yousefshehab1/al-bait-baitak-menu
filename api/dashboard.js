// POST /api/dashboard — checks the dashboard password server-side, then reads
// the order sheet through the Google Apps Script (token added server-side) and
// returns {ok, headers, rows} as JSON. The sheet token and the password live in
// env vars (SHEET_TOKEN, DASHBOARD_PASSWORD, APPS_SCRIPT_URL) and are never
// shipped to the browser.
module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'method' });
  }
  const b = (req.body && typeof req.body === 'object') ? req.body : {};
  const expected = process.env.DASHBOARD_PASSWORD;
  if (!expected) {
    return res.status(500).json({ ok: false, error: 'server not configured' });
  }
  if (b.password !== expected) {
    return res.status(401).json({ ok: false, error: 'wrong password' });
  }
  const token = process.env.SHEET_TOKEN;
  const url = process.env.APPS_SCRIPT_URL;
  if (!token || !url) {
    return res.status(500).json({ ok: false, error: 'server not configured' });
  }
  try {
    const u = url + '?callback=abbServerCb&token=' + encodeURIComponent(token);
    const r = await fetch(u);
    const t = await r.text();
    const m = t.match(/^abbServerCb\((.*)\);?$/s);
    if (!m) {
      return res.status(502).json({ ok: false, error: 'bad upstream' });
    }
    const data = JSON.parse(m[1]);
    if (!data.ok) {
      return res.status(502).json({ ok: false, error: 'upstream refused' });
    }
    return res.status(200).json({ ok: true, headers: data.headers || [], rows: data.rows || [] });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'upstream failed' });
  }
};
