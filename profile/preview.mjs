import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const port = Number(process.env.PORT || 4321);

function renderSection(mode) {
  const bg = mode === 'dark' ? '#0d1117' : '#ffffff';
  const border = mode === 'dark' ? '#30363d' : '#d0d7de';
  const fg = mode === 'dark' ? '#e6edf3' : '#1f2328';
  const suffix = mode;

  const img = (name, w) =>
    `<img src="/profile/cards/${name}-${suffix}.svg" width="${w}" style="display:inline-block;vertical-align:top;margin-bottom:8px;" alt="${name}" />`;

  return `
    <section style="background:${bg};color:${fg};border:1px solid ${border};border-radius:12px;padding:24px;width:896px;max-width:100%;box-sizing:border-box;">
      <div style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.08em;opacity:0.7;margin-bottom:16px;">
        GitHub README Preview (${mode} mode · 896px)
      </div>
      <div style="text-align:center;">
        ${img('header', '100%')}
        ${img('about', '100%')}
        ${img('stack', '100%')}
        <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;">
          <img src="/profile/cards/stats-${suffix}.svg" style="width:49%;height:auto;" alt="stats" />
          <img src="/profile/cards/languages-${suffix}.svg" style="width:49%;height:auto;" alt="languages" />
        </div>
        ${img('streak', '100%')}
        ${img('projects-heading', '100%')}
        <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;">
          <img src="/profile/cards/project-1-${suffix}.svg" style="width:49%;height:auto;" alt="project 1" />
          <img src="/profile/cards/project-2-${suffix}.svg" style="width:49%;height:auto;" alt="project 2" />
        </div>
        <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;">
          <img src="/profile/cards/project-3-${suffix}.svg" style="width:49%;height:auto;" alt="project 3" />
          <img src="/profile/cards/project-4-${suffix}.svg" style="width:49%;height:auto;" alt="project 4" />
        </div>
        <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;">
          <img src="/profile/cards/link-1-${suffix}.svg" style="width:23%;height:auto;" alt="link 1" />
          <img src="/profile/cards/link-2-${suffix}.svg" style="width:23%;height:auto;" alt="link 2" />
          <img src="/profile/cards/link-3-${suffix}.svg" style="width:23%;height:auto;" alt="link 3" />
          <img src="/profile/cards/link-4-${suffix}.svg" style="width:23%;height:auto;" alt="link 4" />
        </div>
        ${img('footer', '100%')}
      </div>
    </section>
  `;
}

const htmlPage = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>GitHub Profile Cards Preview</title>
  <style>
    body {
      margin: 0;
      padding: 32px 16px;
      background: #1a1a1d;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 32px;
    }
  </style>
</head>
<body>
  ${renderSection('light')}
  ${renderSection('dark')}
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(htmlPage);
    return;
  }

  if (urlPath.startsWith('/profile/cards/') && urlPath.endsWith('.svg')) {
    const filePath = path.join(rootDir, urlPath);
    try {
      const data = await fs.readFile(filePath);
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
      res.end(data);
      return;
    } catch {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(port, () => {
  console.log(`Preview server running at http://localhost:${port}`);
});
