// POST /api/log-order — receives an order from the menu page (no secret in the
// browser) and forwards it to the Google Apps Script order log, adding the
// sheet token server-side. The token lives in the SHEET_TOKEN env var and is
// never shipped to the browser.
module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'method' });
  }
  const b = (req.body && typeof req.body === 'object') ? req.body : {};
  if (!b.name || !b.phone) {
    return res.status(400).json({ ok: false, error: 'missing name/phone' });
  }
  const token = process.env.SHEET_TOKEN;
  const url = process.env.APPS_SCRIPT_URL;
  if (!token || !url) {
    return res.status(500).json({ ok: false, error: 'server not configured' });
  }
  // Store the phone as text so Sheets keeps the leading zero.
  const phone = String(b.phone);
  const payload = {
    token: token,
    date: b.date || '',
    name: b.name,
    phone: phone.startsWith("'") ? phone : "'" + phone,
    address: b.address || '',
    village: b.village || '',
    items: b.items || '',
    total: b.total || '',
    delivery: b.delivery || '',
    note: b.note || '',
    orderNo: b.orderNo || '',
    prizeCode: b.prizeCode || ''
  };
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload)
    });
    await r.text();
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'upstream failed' });
  }
};
