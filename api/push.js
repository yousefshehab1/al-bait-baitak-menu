// /api/push — Web Push subscriptions + wheel notification sending.
//   POST {action:'subscribe', subscription:{endpoint,keys:{p256dh,auth}}}
//   POST {action:'notifyWheel', password}  (wheel admin password)
// Secrets in env: SHEET_TOKEN, APPS_SCRIPT_URL, WHEEL_PASSWORD,
// VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY. Never shipped to browser except public key in page.
const webpush = require('web-push');

module.exports = async (req, res) => {
  const token = process.env.SHEET_TOKEN;
  const url = process.env.APPS_SCRIPT_URL;
  if (!token || !url) return res.status(500).json({ ok: false, error: 'server not configured' });
  const callScript = async (payload) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(Object.assign({ token: token }, payload))
    });
    return JSON.parse(await r.text());
  };
  try {
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method' });
    const b = (req.body && typeof req.body === 'object') ? req.body : {};
    if (b.action === 'subscribe') {
      const s = b.subscription || {};
      const endpoint = String(s.endpoint || '');
      const p256dh = String((s.keys || {}).p256dh || '');
      const auth = String((s.keys || {}).auth || '');
      if (!endpoint.startsWith('https://') || !p256dh || !auth) {
        return res.status(400).json({ ok: false, error: 'bad subscription' });
      }
      const data = await callScript({ action: 'pushSubscribe', endpoint, p256dh, auth });
      return res.status(200).json(data);
    }
    if (b.action === 'notifyWheel') {
      const expected = process.env.WHEEL_PASSWORD || process.env.DASHBOARD_PASSWORD;
      if (!expected) return res.status(500).json({ ok: false, error: 'server not configured' });
      if (b.password !== expected) return res.status(401).json({ ok: false, error: 'wrong password' });
      if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
        return res.status(500).json({ ok: false, error: 'push not configured' });
      }
      webpush.setVapidDetails(
        'mailto:yhamdy522@gmail.com',
        process.env.VAPID_PUBLIC_KEY,
        process.env.VAPID_PRIVATE_KEY
      );
      const data = await callScript({ action: 'pushList' });
      const subs = (data && data.subscriptions) || [];
      const payload = JSON.stringify({
        title: 'عجلة الحظ اشتغلت 🎡',
        body: 'عجلة الحظ في البيت بيتك شغالة دلوقتي، ادخل لف واكسب جايزتك',
        url: '/'
      });
      let sent = 0, removed = 0, failed = 0;
      for (const s of subs) {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload
          );
          sent++;
        } catch (e) {
          if (e && (e.statusCode === 404 || e.statusCode === 410)) {
            await callScript({ action: 'pushRemove', endpoint: s.endpoint });
            removed++;
          } else failed++;
        }
      }
      return res.status(200).json({ ok: true, sent, removed, failed, total: subs.length });
    }
    return res.status(400).json({ ok: false, error: 'bad action' });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'upstream failed' });
  }
};
