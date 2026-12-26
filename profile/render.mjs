import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  embedFontCss,
  esc,
  getIconPath,
  mulberry32,
  sampleBadge,
  shortHash,
  wrapSvg
} from './lib/svg-utils.mjs';
import { renderPixelNameMask } from './lib/pixel-font.mjs';
import { buildSevenShades, photoToGrid } from './lib/portrait.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(__dirname, 'config.json');
const dataPath = path.join(__dirname, 'data', 'github.json');
const cardsDir = path.join(__dirname, 'cards');

function buildSampleData(username) {
  const rand = mulberry32(4205);
  const weeks = [];
  const today = new Date('2026-12-26T00:00:00Z');
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 52 * 7 + 1);

  let totalContributions = 0;
  for (let w = 0; w < 52; w++) {
    const contributionDays = [];
    for (let d = 0; d < 7; d++) {
      const cur = new Date(start);
      cur.setUTCDate(start.getUTCDate() + w * 7 + d);
      const date = cur.toISOString().slice(0, 10);
      // Create a realistic streak around weeks 30-32
      let count = 0;
      if (w >= 30 && w <= 31) {
        count = 3 + Math.floor(rand() * 5);
      } else if (w === 51 && d >= 4) {
        count = 2 + Math.floor(rand() * 3);
      } else if (rand() > 0.45) {
        count = Math.floor(rand() * 6);
      }
      totalContributions += count;
      const level =
        count === 0
          ? 'NONE'
          : count <= 1
            ? 'FIRST_QUARTILE'
            : count <= 3
              ? 'SECOND_QUARTILE'
              : count <= 5
                ? 'THIRD_QUARTILE'
                : 'FOURTH_QUARTILE';
      contributionDays.push({ date, contributionCount: count, contributionLevel: level });
    }
    weeks.push({ contributionDays });
  }

  return {
    isSample: true,
    username,
    stats: {
      commits: 248,
      prs: 18,
      issues: 12,
      stars: 27,
      repos: 19,
      followers: 14
    },
    languages: [
      { name: 'Python', size: 54000, color: '#3572A5' },
      { name: 'Jupyter Notebook', size: 22000, color: '#DA5B0B' },
      { name: 'HTML', size: 12000, color: '#e34c26' },
      { name: 'JavaScript', size: 8000, color: '#f1e05a' },
      { name: 'Java', size: 4000, color: '#b07219' }
    ],
    calendar: {
      totalContributions,
      weeks
    }
  };
}

function computeStreaks(calendar) {
  const days = [];
  for (const w of calendar?.weeks || []) {
    for (const d of w.contributionDays || []) {
      days.push(d);
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  let longest = { len: 0, start: '', end: '', dates: new Set() };
  let curLen = 0;
  let curStart = '';

  for (const d of days) {
    if ((d.contributionCount || 0) > 0) {
      if (curLen === 0) curStart = d.date;
      curLen++;
      if (curLen >= longest.len) {
        longest = { len: curLen, start: curStart, end: d.date, dates: new Set() };
      }
    } else {
      curLen = 0;
      curStart = '';
    }
  }

  if (longest.len > 0) {
    for (const d of days) {
      if (d.date >= longest.start && d.date <= longest.end) {
        longest.dates.add(d.date);
      }
    }
  }

  // Current streak (allowing today to be 0 if yesterday had contributions)
  let current = { len: 0, start: '', end: '' };
  let idx = days.length - 1;
  if (idx >= 0 && (days[idx].contributionCount || 0) === 0) {
    idx--;
  }
  if (idx >= 0 && (days[idx].contributionCount || 0) > 0) {
    current.end = days[idx].date;
    while (idx >= 0 && (days[idx].contributionCount || 0) > 0) {
      current.start = days[idx].date;
      current.len++;
      idx--;
    }
  }

  return {
    days,
    total: calendar?.totalContributions ?? days.reduce((s, d) => s + (d.contributionCount || 0), 0),
    longest,
    current
  };
}

function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (candidate.length <= maxChars) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, maxChars - 3) + '...';
  }
  return lines;
}

function levelToIndex(level) {
  switch (level) {
    case 'FIRST_QUARTILE':
      return 1;
    case 'SECOND_QUARTILE':
      return 2;
    case 'THIRD_QUARTILE':
      return 3;
    case 'FOURTH_QUARTILE':
      return 4;
    default:
      return 0;
  }
}

async function renderHeader(config, portraitGrid, mode, palette) {
  const width = 1280;
  const height = 420;
  const shades = buildSevenShades(palette.squares);
  const pitch = 8.5;
  const sq = 7;
  const startX = 44;
  const startY = 40;

  let portraitRects = '';
  for (let r = 0; r < portraitGrid.length; r++) {
    for (let c = 0; c < portraitGrid[r].length; c++) {
      const lvl = portraitGrid[r][c];
      let fill = palette.squares[0];
      if (lvl >= 0) {
        fill = mode === 'light' ? shades[6 - lvl] : shades[lvl];
      }
      const x = (startX + c * pitch).toFixed(1);
      const y = (startY + r * pitch).toFixed(1);
      const delay = (((r + c) / 78) * 1.1).toFixed(2);
      portraitRects += `<rect class="sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="1.6" fill="${fill}"/>`;
    }
  }

  // Right: 5x7 pixel font on a contribution-graph grid
  const cols = 49;
  const rows = 11;
  const nPitch = 16;
  const nSq = 13;
  const nX = 436;
  const nY = 46;
  const mask = renderPixelNameMask(config.shortName, cols, rows);
  const rand = mulberry32(991);

  let nameGridRects = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isName = mask.has(`${r},${c}`);
      const bgLevel = rand() > 0.65 ? (rand() > 0.7 ? 2 : 1) : 0;
      const x = nX + c * nPitch;
      const y = nY + r * nPitch;
      if (isName) {
        const delay = ((c / cols) * 1.0).toFixed(2);
        const sweepDelay = (1.6 + (c / cols) * 0.9).toFixed(2);
        nameGridRects += `<rect class="name-sq" style="animation-delay:${delay}s, ${sweepDelay}s" x="${x}" y="${y}" width="${nSq}" height="${nSq}" rx="2.5" fill="${palette.squares[3]}"/>`;
      } else {
        const delay = (((r + c) / (rows + cols)) * 0.8).toFixed(2);
        nameGridRects += `<rect class="sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${nSq}" height="${nSq}" rx="2.5" fill="${palette.squares[bgLevel]}"/>`;
      }
    }
  }

  const metaY = 264;
  const roleText = config.role || '';
  const locText = config.location || '';
  const userTag = `@${config.username}`;
  const usedText = `${roleText}${locText}${userTag}`;
  const fontCss = await embedFontCss(usedText);

  const css = `
    .sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: sqCycle 12s ease-in-out infinite;
    }
    .name-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: nameCycle 12s ease-in-out infinite, nameSweep 12s ease-in-out infinite;
    }
    @keyframes sqCycle {
      0%, 58% { opacity: 1; transform: scale(1); }
      65%, 71% { opacity: 0.15; transform: scale(0.45); }
      78%, 100% { opacity: 1; transform: scale(1); }
    }
    @keyframes nameCycle {
      0%, 56% { opacity: 1; transform: scale(1); fill: ${palette.squares[3]}; }
      63%, 70% { opacity: 0.2; transform: scale(0.5); fill: ${palette.squares[1]}; }
      76% { opacity: 1; transform: scale(1.12); fill: ${palette.squares[4]}; }
      82%, 100% { opacity: 1; transform: scale(1); fill: ${palette.squares[3]}; }
    }
    @keyframes nameSweep {
      0%, 16% { fill: ${palette.squares[3]}; }
      22% { fill: ${palette.squares[4]}; }
      28%, 100% { fill: ${palette.squares[3]}; }
    }
  `;

  const body = `
    ${portraitRects}
    ${nameGridRects}
    <text x="${nX}" y="${metaY}" font-size="22" font-weight="700" fill="${palette.text}">${esc(roleText)}</text>
    <g transform="translate(${nX}, ${metaY + 26})">
      <rect x="0" y="2" width="12" height="12" rx="3" fill="${palette.squares[3]}"/>
      <text x="22" y="13" font-size="16" font-weight="400" fill="${palette.secondary}">${esc(locText)}</text>
      <rect x="${22 + locText.length * 10 + 24}" y="2" width="12" height="12" rx="3" fill="${palette.squares[2]}"/>
      <text x="${22 + locText.length * 10 + 46}" y="13" font-size="16" font-weight="400" fill="${palette.secondary}">${esc(userTag)}</text>
    </g>
    <g transform="translate(${nX}, ${metaY + 72})">
      <rect width="14" height="14" rx="3" fill="${palette.squares[0]}"/>
      <rect x="20" width="14" height="14" rx="3" fill="${palette.squares[1]}"/>
      <rect x="40" width="14" height="14" rx="3" fill="${palette.squares[2]}"/>
      <rect x="60" width="14" height="14" rx="3" fill="${palette.squares[3]}"/>
      <rect x="80" width="14" height="14" rx="3" fill="${palette.squares[4]}"/>
    </g>
  `;

  return wrapSvg({
    width,
    height,
    palette,
    fontCss,
    css,
    body,
    title: `${config.shortName} - ${roleText}`
  });
}

async function renderAbout(config, palette) {
  const width = 1280;
  const commits = (config.about || []).slice(0, 6);
  const rowH = 48;
  const startY = 82;
  const height = startY + commits.length * rowH + 24;
  const lineX = 56;
  const lineLen = Math.max(40, (commits.length - 1) * rowH);

  let usedText = 'git log --graph --oneline (HEAD -> main) ';
  let rowsSvg = '';

  commits.forEach((c, idx) => {
    const hash = shortHash(`${c.message}|${c.date}`);
    const isHead = idx === 0;
    const y = startY + idx * rowH;
    const delay = (idx * 0.22).toFixed(2);
    usedText += hash + c.message + c.date;

    rowsSvg += `
      <g class="commit-row" style="animation-delay:${delay}s">
        <rect x="${lineX - 7}" y="${y - 7}" width="14" height="14" rx="3" fill="${isHead ? palette.squares[3] : palette.squares[2]}" stroke="${palette.card}" stroke-width="2"/>
        <text x="88" y="${y + 5}" font-size="15" font-weight="700" fill="${palette.squares[3]}">${esc(hash)}</text>
        ${
          isHead
            ? `<rect x="164" y="${y - 12}" width="136" height="22" rx="5" fill="${palette.squares[0]}" stroke="${palette.squares[3]}" stroke-width="1"/>
               <text x="232" y="${y + 3}" text-anchor="middle" font-size="12" font-weight="700" fill="${palette.squares[3]}">(HEAD -&gt; main)</text>`
            : ''
        }
        <text x="${isHead ? 314 : 164}" y="${y + 5}" font-size="15" font-weight="400" fill="${palette.text}">${esc(c.message)}</text>
        <text x="${width - 42}" y="${y + 5}" text-anchor="end" font-size="13" font-weight="400" fill="${palette.secondary}">${esc(c.date)}</text>
      </g>
    `;
  });

  const fontCss = await embedFontCss(usedText);
  const css = `
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawBranch 12s ease-in-out infinite;
    }
    .commit-row {
      transform-box: fill-box;
      transform-origin: left center;
      animation: rowCycle 12s ease-in-out infinite;
    }
    @keyframes drawBranch {
      0%, 58% { stroke-dashoffset: 0; }
      65%, 71% { stroke-dashoffset: ${lineLen}; }
      84%, 100% { stroke-dashoffset: 0; }
    }
    @keyframes rowCycle {
      0%, 58% { opacity: 1; transform: translateX(0); }
      65%, 71% { opacity: 0; transform: translateX(-10px); }
      79%, 100% { opacity: 1; transform: translateX(0); }
    }
  `;

  const body = `
    <text x="42" y="42" font-size="15" font-weight="700" fill="${palette.secondary}">$ git log --graph --oneline</text>
    <line class="branch-line" x1="${lineX}" y1="${startY}" x2="${lineX}" y2="${startY + lineLen}" stroke="${palette.squares[2]}" stroke-width="3" stroke-linecap="round"/>
    ${rowsSvg}
  `;

  return wrapSvg({ width, height, palette, fontCss, css, body, title: 'About - Git Log' });
}

async function renderStack(config, palette) {
  const width = 1280;
  const items = (config.stack || []).slice(0, 16);
  const cols = 8;
  const rows = Math.ceil(items.length / cols) || 1;
  const tileW = 136;
  const tileH = 104;
  const gap = 16;
  const startX = (width - (cols * tileW + (cols - 1) * gap)) / 2;
  const startY = 66;
  const height = startY + rows * tileH + (rows - 1) * gap + 32;

  let usedText = 'Tech Stack ';
  let tilesSvg = '';

  items.forEach((item, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = startX + c * (tileW + gap);
    const y = startY + r * (tileH + gap);
    const delay = (idx * 0.08).toFixed(2);
    const iconPath = getIconPath(item.icon || item.name);
    usedText += item.name;

    tilesSvg += `
      <g class="tile" style="animation-delay:${delay}s">
        <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="12" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
        <g transform="translate(${x + tileW / 2 - 16}, ${y + 20}) scale(1.333)">
          <path d="${iconPath}" fill="${palette.squares[3]}"/>
        </g>
        <text x="${x + tileW / 2}" y="${y + 82}" text-anchor="middle" font-size="13" font-weight="700" fill="${palette.text}">${esc(item.name)}</text>
      </g>
    `;
  });

  const fontCss = await embedFontCss(usedText);
  const css = `
    .tile {
      transform-box: fill-box;
      transform-origin: center;
      animation: flipTile 12s ease-in-out infinite;
    }
    @keyframes flipTile {
      0%, 58% { opacity: 1; transform: scaleX(1); }
      65%, 71% { opacity: 0.15; transform: scaleX(0.05); }
      78%, 100% { opacity: 1; transform: scaleX(1); }
    }
  `;

  const body = `
    <text x="42" y="42" font-size="15" font-weight="700" fill="${palette.secondary}">Tech Stack</text>
    ${tilesSvg}
  `;

  return wrapSvg({ width, height, palette, fontCss, css, body, title: 'Tech Stack' });
}

async function renderStats(data, palette) {
  const width = 630;
  const height = 340;
  const s = data.stats;
  const metrics = [
    { label: 'Commits', value: s.commits },
    { label: 'PRs', value: s.prs },
    { label: 'Issues', value: s.issues },
    { label: 'Stars', value: s.stars },
    { label: 'Repos', value: s.repos }
  ];

  const colW = 104;
  const gap = 12;
  const startX = (width - (metrics.length * colW + (metrics.length - 1) * gap)) / 2;
  const baseY = 286;
  const blockH = 16;
  const blockGap = 4;
  const blockW = 54;

  let usedText = 'GitHub Stats Sample data 0123456789';
  let towersSvg = '';

  metrics.forEach((m, mi) => {
    const cx = startX + mi * (colW + gap) + colW / 2;
    const val = Math.max(0, Number(m.value) || 0);
    const blocks = val === 0 ? 0 : Math.max(1, Math.min(10, Math.round(Math.log10(val + 1) * 3.1)));
    usedText += m.label + String(val);

    let blocksSvg = '';
    for (let b = 0; b < blocks; b++) {
      const by = baseY - (b + 1) * (blockH + blockGap);
      const shadeIdx = Math.min(4, 1 + Math.floor((b / 10) * 4));
      const delay = (mi * 0.1 + b * 0.06).toFixed(2);
      blocksSvg += `<rect class="drop-block" style="animation-delay:${delay}s" x="${cx - blockW / 2}" y="${by}" width="${blockW}" height="${blockH}" rx="4" fill="${palette.squares[shadeIdx]}"/>`;
    }

    const topY = baseY - blocks * (blockH + blockGap) - 10;
    const valDelay = (mi * 0.1 + blocks * 0.06).toFixed(2);

    towersSvg += `
      ${blocksSvg}
      <text class="drop-block" style="animation-delay:${valDelay}s" x="${cx}" y="${topY}" text-anchor="middle" font-size="16" font-weight="700" fill="${palette.text}">${val}</text>
      <text x="${cx}" y="${baseY + 24}" text-anchor="middle" font-size="13" font-weight="400" fill="${palette.secondary}">${esc(m.label)}</text>
    `;
  });

  const fontCss = await embedFontCss(usedText);
  const css = `
    .drop-block {
      transform-box: fill-box;
      transform-origin: center;
      animation: dropIn 12s ease-in-out infinite;
    }
    @keyframes dropIn {
      0%, 58% { opacity: 1; transform: translateY(0); }
      65%, 71% { opacity: 0; transform: translateY(-18px); }
      78%, 100% { opacity: 1; transform: translateY(0); }
    }
  `;

  const body = `
    <text x="32" y="40" font-size="15" font-weight="700" fill="${palette.secondary}">GitHub Stats</text>
    ${data.isSample ? sampleBadge(width - 112, 24, palette) : ''}
    ${towersSvg}
  `;

  return wrapSvg({ width, height, palette, fontCss, css, body, title: 'GitHub Stats' });
}

async function renderLanguages(data, palette) {
  const width = 630;
  const height = 340;
  const langs = (data.languages || []).slice(0, 5);
  const totalSize = langs.reduce((sum, l) => sum + (l.size || 0), 0) || 1;

  const langColors = [
    palette.squares[3],
    palette.squares[4],
    palette.squares[2],
    palette.squares[1],
    palette.secondary
  ];

  // Allocate 100 squares proportionally
  const shares = langs.map((l, idx) => ({
    name: l.name,
    pct: Math.round(((l.size || 0) / totalSize) * 100),
    color: langColors[idx % langColors.length]
  }));
  let sumPct = shares.reduce((s, l) => s + l.pct, 0);
  if (shares.length > 0 && sumPct !== 100) {
    shares[0].pct = Math.max(0, shares[0].pct + (100 - sumPct));
  }

  const cells = [];
  for (const s of shares) {
    for (let i = 0; i < s.pct && cells.length < 100; i++) {
      cells.push(s.color);
    }
  }
  while (cells.length < 100) {
    cells.push(palette.squares[0]);
  }

  const gridX = 36;
  const gridY = 70;
  const pitch = 23;
  const sq = 19;

  let gridSvg = '';
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const delay = (i * 0.012).toFixed(2);
    gridSvg += `<rect class="lang-sq" style="animation-delay:${delay}s" x="${gridX + c * pitch}" y="${gridY + r * pitch}" width="${sq}" height="${sq}" rx="4" fill="${cells[i]}"/>`;
  }

  let usedText = 'Languages Sample data 0123456789%';
  let legendSvg = '';
  shares.forEach((s, idx) => {
    const ly = 96 + idx * 38;
    usedText += s.name + String(s.pct);
    legendSvg += `
      <g transform="translate(304, ${ly})">
        <rect width="16" height="16" rx="4" fill="${s.color}"/>
        <text x="26" y="13" font-size="14" font-weight="700" fill="${palette.text}">${esc(s.name)}</text>
        <text x="290" y="13" text-anchor="end" font-size="14" font-weight="400" fill="${palette.secondary}">${s.pct}%</text>
      </g>
    `;
  });

  const fontCss = await embedFontCss(usedText);
  const css = `
    .lang-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: langPop 12s ease-in-out infinite;
    }
    @keyframes langPop {
      0%, 58% { opacity: 1; transform: scale(1); }
      65%, 71% { opacity: 0.15; transform: scale(0.4); }
      78%, 100% { opacity: 1; transform: scale(1); }
    }
  `;

  const body = `
    <text x="32" y="40" font-size="15" font-weight="700" fill="${palette.secondary}">Languages</text>
    ${data.isSample ? sampleBadge(width - 112, 24, palette) : ''}
    ${gridSvg}
    ${legendSvg}
  `;

  return wrapSvg({ width, height, palette, fontCss, css, body, title: 'Top Languages' });
}

async function renderStreak(data, palette) {
  const width = 1280;
  const height = 280;
  const weeks = data.calendar?.weeks || [];
  const streaks = computeStreaks(data.calendar);

  const pitch = 14.5;
  const sq = 11.5;
  const startX = 40;
  const startY = 74;

  let graphSvg = '';
  let streakIndex = 0;
  weeks.slice(-53).forEach((w, wi) => {
    (w.contributionDays || []).forEach((d, di) => {
      const x = (startX + wi * pitch).toFixed(1);
      const y = (startY + di * pitch).toFixed(1);
      const lvl = levelToIndex(d.contributionLevel);
      const isLongest = streaks.longest.dates.has(d.date);
      const delay = ((wi / 53) * 0.9).toFixed(2);
      if (isLongest) {
        const sDelay = (1.3 + streakIndex * 0.08).toFixed(2);
        streakIndex++;
        graphSvg += `<rect class="streak-sq" style="animation-delay:${delay}s, ${sDelay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${palette.squares[Math.max(3, lvl)]}"/>`;
      } else {
        graphSvg += `<rect class="cal-sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${palette.squares[lvl]}"/>`;
      }
    });
  });

  const statsX = 850;
  const totalStr = String(streaks.total);
  const curStr = `${streaks.current.len} days`;
  const curDates = streaks.current.len > 0 ? `${streaks.current.start} -> ${streaks.current.end}` : 'No active streak';
  const longStr = `${streaks.longest.len} days`;
  const longDates = streaks.longest.len > 0 ? `${streaks.longest.start} -> ${streaks.longest.end}` : '—';

  const usedText = `Contribution Streak Sample data Total Current Longest ${totalStr} ${curStr} ${curDates} ${longStr} ${longDates}`;
  const fontCss = await embedFontCss(usedText);

  const css = `
    .cal-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: calCycle 12s ease-in-out infinite;
    }
    .streak-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: calCycle 12s ease-in-out infinite, streakGlow 12s ease-in-out infinite;
    }
    @keyframes calCycle {
      0%, 58% { opacity: 1; transform: scale(1); }
      65%, 71% { opacity: 0.15; transform: scale(0.4); }
      78%, 100% { opacity: 1; transform: scale(1); }
    }
    @keyframes streakGlow {
      0%, 15% { fill: ${palette.squares[3]}; }
      22% { fill: ${palette.squares[4]}; transform: scale(1.18); }
      30%, 100% { fill: ${palette.squares[3]}; transform: scale(1); }
    }
  `;

  const body = `
    <text x="40" y="42" font-size="15" font-weight="700" fill="${palette.secondary}">Contribution Streak</text>
    ${data.isSample ? sampleBadge(width - 116, 24, palette) : ''}
    ${graphSvg}
    <g transform="translate(${statsX}, 76)">
      <text x="0" y="0" font-size="13" fill="${palette.secondary}">Total Contributions</text>
      <text x="0" y="28" font-size="26" font-weight="700" fill="${palette.text}">${esc(totalStr)}</text>

      <text x="0" y="68" font-size="13" fill="${palette.secondary}">Current Streak</text>
      <text x="0" y="94" font-size="22" font-weight="700" fill="${palette.squares[3]}">${esc(curStr)}</text>
      <text x="0" y="113" font-size="12" fill="${palette.secondary}">${esc(curDates)}</text>

      <text x="0" y="148" font-size="13" fill="${palette.secondary}">Longest Streak</text>
      <text x="0" y="174" font-size="22" font-weight="700" fill="${palette.squares[4]}">${esc(longStr)}</text>
      <text x="0" y="193" font-size="12" fill="${palette.secondary}">${esc(longDates)}</text>
    </g>
  `;

  return wrapSvg({ width, height, palette, fontCss, css, body, title: 'Contribution Streak' });
}

async function renderProjectsHeading(palette) {
  const width = 1280;
  const height = 76;
  const usedText = 'Featured Projects';
  const fontCss = await embedFontCss(usedText);

  const css = `
    .hdr-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: sqPulse 12s ease-in-out infinite;
    }
    @keyframes sqPulse {
      0%, 58% { opacity: 1; transform: scale(1); }
      65%, 71% { opacity: 0.2; transform: scale(0.5); }
      78%, 100% { opacity: 1; transform: scale(1); }
    }
  `;

  const body = `
    <rect class="hdr-sq" x="36" y="29" width="18" height="18" rx="4" fill="${palette.squares[3]}"/>
    <rect class="hdr-sq" style="animation-delay:0.1s" x="60" y="29" width="18" height="18" rx="4" fill="${palette.squares[2]}"/>
    <text x="92" y="44" font-size="18" font-weight="700" fill="${palette.text}">Featured Projects</text>
  `;

  return wrapSvg({ width, height, palette, fontCss, css, body, title: 'Featured Projects' });
}

async function renderProjectCard(project, index, palette) {
  const width = 630;
  const height = 210;
  const descLines = wrapText(project.description, 56, 2);
  const tags = (project.tags || []).slice(0, 3);
  const usedText = `${project.name} ${descLines.join(' ')} ${project.language} ${tags.join(' ')}`;
  const fontCss = await embedFontCss(usedText);

  let tagsSvg = '';
  let tx = 36;
  tags.forEach((tag, ti) => {
    const w = tag.length * 8 + 20;
    const delay = (index * 0.1 + ti * 0.08).toFixed(2);
    tagsSvg += `
      <g class="tag-pill" style="animation-delay:${delay}s" transform="translate(${tx}, 158)">
        <rect width="${w}" height="24" rx="6" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
        <text x="${w / 2}" y="16" text-anchor="middle" font-size="12" font-weight="400" fill="${palette.secondary}">${esc(tag)}</text>
      </g>
    `;
    tx += w + 10;
  });

  const css = `
    .tag-pill, .proj-dot {
      transform-box: fill-box;
      transform-origin: center;
      animation: popIn 12s ease-in-out infinite;
    }
    @keyframes popIn {
      0%, 58% { opacity: 1; transform: scale(1); }
      65%, 71% { opacity: 0.2; transform: scale(0.6); }
      78%, 100% { opacity: 1; transform: scale(1); }
    }
  `;

  const body = `
    <rect class="proj-dot" x="36" y="32" width="14" height="14" rx="3" fill="${palette.squares[3]}"/>
    <text x="60" y="45" font-size="18" font-weight="700" fill="${palette.text}">${esc(project.name)}</text>
    <text x="36" y="84" font-size="14" fill="${palette.secondary}">${esc(descLines[0] || '')}</text>
    ${descLines[1] ? `<text x="36" y="106" font-size="14" fill="${palette.secondary}">${esc(descLines[1])}</text>` : ''}
    <g transform="translate(36, 130)">
      <circle cx="6" cy="6" r="5" fill="${palette.squares[3]}"/>
      <text x="18" y="10" font-size="13" font-weight="700" fill="${palette.text}">${esc(project.language)}</text>
    </g>
    ${tagsSvg}
  `;

  return wrapSvg({ width, height, palette, fontCss, css, body, title: project.name });
}

async function renderLinkCard(link, index, palette) {
  const width = 300;
  const height = 92;
  const iconPath = getIconPath(link.icon || link.label);
  const fontCss = await embedFontCss(link.label);
  const delay = (index * 0.12).toFixed(2);

  const css = `
    .link-inner {
      transform-box: fill-box;
      transform-origin: center;
      animation: linkPop 12s ease-in-out infinite;
    }
    @keyframes linkPop {
      0%, 58% { opacity: 1; transform: scale(1); }
      65%, 71% { opacity: 0.25; transform: scale(0.82); }
      78%, 100% { opacity: 1; transform: scale(1); }
    }
  `;

  const body = `
    <g class="link-inner" style="animation-delay:${delay}s">
      <rect x="22" y="22" width="48" height="48" rx="10" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
      <g transform="translate(34, 34)">
        <path d="${iconPath}" fill="${palette.squares[3]}"/>
      </g>
      <text x="86" y="52" font-size="18" font-weight="700" fill="${palette.text}">${esc(link.label)}</text>
      <rect x="264" y="38" width="14" height="14" rx="3" fill="${palette.squares[2]}"/>
    </g>
  `;

  return wrapSvg({ width, height, palette, fontCss, css, body, title: link.label });
}

async function renderFooter(palette) {
  const width = 1280;
  const height = 110;
  const cmd = '$ git push origin main';
  const done = 'Everything up-to-date';
  const fontCss = await embedFontCss(cmd + done);

  const count = 28;
  const startX = 330;
  const pitch = 20;
  let barSvg = '';
  for (let i = 0; i < count; i++) {
    const shade = palette.squares[1 + Math.floor((i / count) * 4)];
    const delay = (i * 0.03).toFixed(2);
    barSvg += `<rect class="bar-sq" style="animation-delay:${delay}s" x="${startX + i * pitch}" y="47" width="15" height="15" rx="3" fill="${shade}"/>`;
  }

  const css = `
    .bar-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: barFill 12s ease-in-out infinite;
    }
    .done-txt {
      animation: doneFade 12s ease-in-out infinite;
    }
    @keyframes barFill {
      0%, 58% { opacity: 1; transform: scale(1); }
      65%, 71% { opacity: 0.15; transform: scale(0.4); }
      78%, 100% { opacity: 1; transform: scale(1); }
    }
    @keyframes doneFade {
      0%, 58% { opacity: 1; }
      65%, 78% { opacity: 0; }
      85%, 100% { opacity: 1; }
    }
  `;

  const body = `
    <text x="42" y="60" font-size="16" font-weight="700" fill="${palette.text}">${esc(cmd)}</text>
    ${barSvg}
    <text class="done-txt" x="${width - 42}" y="60" text-anchor="end" font-size="16" font-weight="700" fill="${palette.squares[3]}">${esc(done)}</text>
  `;

  return wrapSvg({ width, height, palette, fontCss, css, body, title: 'Everything up-to-date' });
}

function pictureHtml(baseName, alt, widthAttr) {
  return `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${baseName}-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="profile/cards/${baseName}-light.svg" />
  <img alt="${esc(alt)}" src="profile/cards/${baseName}-light.svg" width="${widthAttr}" />
</picture>`;
}

function buildReadme(config) {
  const projects = (config.projects || []).slice(0, 4);
  const links = (config.links || []).slice(0, 4);

  const projectPair = (pair, offset) =>
    pair
      .map(
        (p, idx) => `<a href="${esc(p.url)}">
${pictureHtml(`project-${offset + idx + 1}`, `${p.name} - ${p.description}`, '49%')}
</a>`
      )
      .join('\n');

  const linksRow = links
    .map(
      (l, idx) => `<a href="${esc(l.url)}">
${pictureHtml(`link-${idx + 1}`, l.label, '23%')}
</a>`
    )
    .join('\n');

  return `<div align="center">

${pictureHtml('header', `${config.shortName} - ${config.role}`, '100%')}

${pictureHtml('about', `About ${config.shortName} - Git log`, '100%')}

${pictureHtml('stack', 'Tech Stack', '100%')}

${pictureHtml('stats', 'GitHub Stats', '49%')}
${pictureHtml('languages', 'Top Languages', '49%')}

${pictureHtml('streak', 'Contribution Streak', '100%')}

${pictureHtml('projects-heading', 'Featured Projects', '100%')}

${projectPair(projects.slice(0, 2), 0)}

${projectPair(projects.slice(2, 4), 2)}

${linksRow}

${pictureHtml('footer', 'Everything up-to-date', '100%')}

</div>
`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
  let data;
  try {
    data = JSON.parse(await fs.readFile(dataPath, 'utf8'));
    data.isSample = false;
  } catch {
    data = buildSampleData(config.username);
  }

  const photoPath = path.resolve(rootDir, config.photo || 'profile/assets/avatar.png');
  const portraitGrid = await photoToGrid(photoPath, 40);

  await fs.mkdir(cardsDir, { recursive: true });

  const tasks = [];
  for (const mode of ['light', 'dark']) {
    const palette = config.colors[mode];
    const writeCard = async (name, svgPromise) => {
      const svg = await svgPromise;
      await fs.writeFile(path.join(cardsDir, `${name}-${mode}.svg`), svg, 'utf8');
    };

    tasks.push(writeCard('header', renderHeader(config, portraitGrid, mode, palette)));
    tasks.push(writeCard('about', renderAbout(config, palette)));
    tasks.push(writeCard('stack', renderStack(config, palette)));
    tasks.push(writeCard('stats', renderStats(data, palette)));
    tasks.push(writeCard('languages', renderLanguages(data, palette)));
    tasks.push(writeCard('streak', renderStreak(data, palette)));
    tasks.push(writeCard('projects-heading', renderProjectsHeading(palette)));

    (config.projects || []).slice(0, 4).forEach((proj, idx) => {
      tasks.push(writeCard(`project-${idx + 1}`, renderProjectCard(proj, idx, palette)));
    });

    (config.links || []).slice(0, 4).forEach((link, idx) => {
      tasks.push(writeCard(`link-${idx + 1}`, renderLinkCard(link, idx, palette)));
    });

    tasks.push(writeCard('footer', renderFooter(palette)));
  }

  await Promise.all(tasks);
  await fs.writeFile(path.join(rootDir, 'README.md'), buildReadme(config), 'utf8');
  console.log(`Rendered ${tasks.length} SVG cards to profile/cards/ and updated README.md (${data.isSample ? 'sample data' : 'live GitHub data'}).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
