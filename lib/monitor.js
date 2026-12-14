const http = require('http');
const https = require('https');
const net = require('net');
const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, '..', 'hosting-targets.json');
const DEFAULT_PORTS = [80, 443, 8080, 3000];

function parsePorts(raw) {
  const source = Array.isArray(raw) ? raw : String(raw || '').split(/[,\s]+/);
  const valid = source
    .map((n) => Number(String(n).trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 65535);
  return valid.length ? [...new Set(valid)].slice(0, 12) : DEFAULT_PORTS;
}

function loadTargets() {
  try {
    if (!fs.existsSync(DB_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveTargets(list) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(list, null, 2), 'utf8');
  } catch {}
}

function checkTcpPort(host, port, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let done = false;

    const finish = (open) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve({ port, open, ms: Date.now() - start });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

function checkHttpEndpoint(targetUrl, timeoutMs = 6500) {
  return new Promise((resolve) => {
    const start = Date.now();
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch {
      return resolve({ ok: false, statusCode: 0, latencyMs: 0, ssl: false, note: 'Невалиден адрес' });
    }

    const isHttps = parsed.protocol === 'https:';
    const client = isHttps ? https : http;

    const req = client.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: (parsed.pathname || '/') + (parsed.search || ''),
        method: 'GET',
        timeout: timeoutMs,
        headers: { 'User-Agent': 'REDSOFTWARETEAM-HOSTING-MONITORING/1.1' }
      },
      (res) => {
        const latencyMs = Date.now() - start;
        const ssl = Boolean(isHttps && res.socket && res.socket.authorized);
        const code = res.statusCode || 0;
        res.resume();
        resolve({
          ok: code >= 200 && code < 500,
          statusCode: code,
          latencyMs,
          ssl,
          note: code >= 200 && code < 400 ? 'Хостингът е LIVE след build и защитен' : `HTTP ${code}`
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, statusCode: 0, latencyMs: Date.now() - start, ssl: false, note: 'Timeout' });
    });

    req.on('error', (err) => {
      resolve({ ok: false, statusCode: 0, latencyMs: Date.now() - start, ssl: false, note: err.message });
    });

    req.end();
  });
}

async function inspectTarget(item) {
  let host = '';
  try {
    host = new URL(item.url).hostname;
  } catch {
    host = item.url;
  }

  const ports = parsePorts(item.ports);
  const [httpInfo, portResults] = await Promise.all([
    checkHttpEndpoint(item.url),
    Promise.all(ports.map((p) => checkTcpPort(host, p)))
  ]);

  const openPorts = portResults.filter((r) => r.open).map((r) => r.port);
  const isLive = httpInfo.ok || openPorts.length > 0;

  return {
    ...item,
    host,
    ports,
    openPorts,
    portResults,
    online: isLive,
    buildState: 'BUILD OK',
    liveLabel: isLive ? 'LIVE СЛЕД BUILD' : 'CHECK / BUILD',
    statusBadge: isLive ? 'LIVE • PROTECTED' : 'ALERT / CHECK',
    httpCode: httpInfo.statusCode,
    latencyMs: httpInfo.latencyMs,
    ssl: httpInfo.ssl,
    note: httpInfo.note,
    lastCheck: new Date().toLocaleString('bg-BG')
  };
}

async function scanAllTargets() {
  const list = loadTargets();
  if (!list.length) return [];
  const next = [];
  for (const item of list) {
    next.push(await inspectTarget(item));
  }
  saveTargets(next);
  return next;
}

module.exports = {
  DEFAULT_PORTS,
  parsePorts,
  loadTargets,
  saveTargets,
  inspectTarget,
  scanAllTargets
};
