import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import * as simpleIcons from 'simple-icons';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, '..', 'assets');

let fontBuffersPromise = null;

async function loadFonts() {
  if (!fontBuffersPromise) {
    fontBuffersPromise = Promise.all([
      fs.readFile(path.join(assetsDir, 'JetBrainsMono-Regular.ttf')),
      fs.readFile(path.join(assetsDir, 'JetBrainsMono-Bold.ttf'))
    ]);
  }
  return fontBuffersPromise;
}

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function shortHash(text) {
  return crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 7);
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function embedFontCss(usedText) {
  const [regularBuf, boldBuf] = await loadFonts();
  const uniqueChars = [...new Set((usedText || ' ').split(''))].join('') || ' ';
  const [subReg, subBold] = await Promise.all([
    subsetFont(regularBuf, uniqueChars, { targetFormat: 'woff2' }),
    subsetFont(boldBuf, uniqueChars, { targetFormat: 'woff2' })
  ]);
  return `
    @font-face {
      font-family: 'JetBrains Mono';
      font-style: normal;
      font-weight: 400;
      src: url(data:font/woff2;base64,${Buffer.from(subReg).toString('base64')}) format('woff2');
    }
    @font-face {
      font-family: 'JetBrains Mono';
      font-style: normal;
      font-weight: 700;
      src: url(data:font/woff2;base64,${Buffer.from(subBold).toString('base64')}) format('woff2');
    }
  `;
}

const SLUG_ALIASES = {
  vscode: 'visualstudiocode',
  'vs-code': 'visualstudiocode',
  nodejs: 'nodedotjs',
  'node.js': 'nodedotjs',
  css3: 'css',
  java: 'openjdk',
  email: 'maildotru'
};

const FALLBACK_ICONS = {
  langchain:
    'M7 6a3 3 0 0 1 3-3h2v2h-2a1 1 0 0 0 0 2h2v2h-2a3 3 0 0 1-3-3zm7-3h2a3 3 0 0 1 0 6h-2V7h2a1 1 0 1 0 0-2h-2V3zm-5 8h6v2H9v-2zm-2 4a3 3 0 0 1 3-3h2v2h-2a1 1 0 0 0 0 2h2v2h-2a3 3 0 0 1-3-3zm7-3h2a3 3 0 0 1 0 6h-2v-2h2a1 1 0 1 0 0-2h-2v-2z',
  linkedin:
    'M4.98 3.5a2.48 2.48 0 1 1 0 4.96 2.48 2.48 0 0 1 0-4.96zM3 9.75h3.96V21H3V9.75zm6.56 0h3.8v1.54h.05c.53-1 1.82-2.06 3.75-2.06 4.01 0 4.75 2.64 4.75 6.07V21h-3.96v-5.05c0-1.2-.02-2.75-1.68-2.75-1.68 0-1.94 1.31-1.94 2.66V21H9.56V9.75z',
  visualstudiocode:
    'M17.5 2L8.2 10.5 4.1 7.4 2 8.7v6.6l2.1 1.3 4.1-3.1L17.5 22l4.5-2.1V4.1L17.5 2zm0 4.6v10.8L11.2 12l6.3-5.4z',
  maildotru:
    'M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm9 7.2L4.8 7h14.4L12 12.2zm0 2.4l8-5.7V17H4V8.9l8 5.7z',
  default:
    'M12 2l8.66 5v10L12 22l-8.66-5V7L12 2zm0 2.3L5.34 8.15v7.7L12 19.7l6.66-3.85v-7.7L12 4.3z'
};

export function getIconPath(slugOrName) {
  const raw = String(slugOrName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const slug = SLUG_ALIASES[raw] || raw;
  const key = 'si' + slug.charAt(0).toUpperCase() + slug.slice(1);
  if (simpleIcons[key]?.path) {
    return simpleIcons[key].path;
  }
  for (const icon of Object.values(simpleIcons)) {
    if (icon && typeof icon === 'object' && icon.slug === slug && icon.path) {
      return icon.path;
    }
  }
  return FALLBACK_ICONS[slug] || FALLBACK_ICONS[raw] || FALLBACK_ICONS.default;
}

export function sampleBadge(x, y, palette) {
  return `
    <g transform="translate(${x}, ${y})">
      <rect width="84" height="20" rx="5" fill="${palette.squares[0]}" stroke="${palette.border}" stroke-width="1"/>
      <text x="42" y="13.5" text-anchor="middle" font-size="10" font-weight="600" fill="${palette.secondary}">Sample data</text>
    </g>
  `;
}

export function wrapSvg({ width, height, palette, fontCss, css, body, title }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <style>
    ${fontCss}
    svg {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    text {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    ${css}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
  </style>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="16" fill="${palette.card}" stroke="${palette.border}" stroke-width="1"/>
  ${body}
</svg>
`;
}
