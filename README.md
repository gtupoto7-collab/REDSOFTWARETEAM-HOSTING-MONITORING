# REDSOFTWARETEAM-HOSTING-MONITORING

Хостинг мониторинг и проверка на портове с нулеви външни зависимости (чист Node.js), разработен за **RED SOFTWARE TEAM LTD**.

## Файлове
- `server.js` — HTTP сървър, API endpoints (`/api/health`, `/api/targets`, `/api/scan`) и keep-aliveping.
- `lib/monitor.js` — TCP port scanner, HTTP/HTTPS проверка, измерване на latency и запис в `hosting-targets.json`.
- `public/index.html` — уеб панел за управление, проверка на портове и статус на защита.

## Настройки в Render
- **Build Command:** `echo ok`
- **Start Command:** `node server.js`
