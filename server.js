const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const {
  parsePorts,
  loadTargets,
  saveTargets,
  inspectTarget,
  scanAllTargets
} = require('./lib/monitor');

const PORT = process.env.PORT || 3000;
const HTML_PATH = path.join(__dirname, 'public', 'index.html');

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function keepAlivePing() {
  const base = process.env.RENDER_EXTERNAL_URL || `http://127.0.0.1:${PORT}`;
  const healthUrl = `${base.replace(/\/$/, '')}/api/health`;
  const client = healthUrl.startsWith('https://') ? https : http;
  client.get(healthUrl, (res) => res.resume()).on('error', () => {});
}

setInterval(scanAllTargets, 45 * 1000);
setInterval(keepAlivePing, 4 * 60 * 1000);

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      service: 'REDSOFTWARETEAM-HOSTING-MONITORING',
      protected: true,
      uptimeSec: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    });
  }

  if (urlPath === '/api/targets' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, targets: loadTargets() });
  }

  if (urlPath === '/api/scan' && req.method === 'POST') {
    const targets = await scanAllTargets();
    return sendJson(res, 200, { ok: true, targets });
  }

  if (urlPath === '/api/targets' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const data = JSON.parse(body || '{}');
        const owner = String(data.owner || 'Хостинг цел').trim() || 'Хостинг цел';
        let targetUrl = String(data.url || '').trim();
        if (!targetUrl) return sendJson(res, 400, { ok: false, error: 'Въведи адрес.' });
        if (!/^https?:\/\//i.test(targetUrl)) targetUrl = 'https://' + targetUrl;

        const baseItem = {
          id: Date.now(),
          owner,
          url: targetUrl,
          ports: parsePorts(data.ports),
          addedAt: new Date().toLocaleString('bg-BG')
        };

        const inspected = await inspectTarget(baseItem);
        const targets = loadTargets();
        targets.unshift(inspected);
        saveTargets(targets);
        return sendJson(res, 200, { ok: true, target: inspected, targets });
      } catch {
        return sendJson(res, 400, { ok: false, error: 'Невалидни данни.' });
      }
    });
    return;
  }

  const checkMatch = urlPath.match(/^\/api\/targets\/(\d+)\/check$/);
  if (checkMatch && req.method === 'POST') {
    const id = Number(checkMatch[1]);
    const targets = loadTargets();
    const idx = targets.findIndex((t) => t.id === id);
    if (idx !== -1) {
      targets[idx] = await inspectTarget(targets[idx]);
      saveTargets(targets);
    }
    return sendJson(res, 200, { ok: true, targets });
  }

  if (urlPath.startsWith('/api/targets/') && req.method === 'DELETE') {
    const id = Number(urlPath.split('/').pop());
    const targets = loadTargets().filter((t) => t.id !== id);
    saveTargets(targets);
    return sendJson(res, 200, { ok: true, targets });
  }

  fs.readFile(HTML_PATH, (err, html) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Error loading public/index.html');
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[REDSOFTWARETEAM-HOSTING-MONITORING] Running on 0.0.0.0:${PORT}`);
  keepAlivePing();
  scanAllTargets().catch(() => {});
});
