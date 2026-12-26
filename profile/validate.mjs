import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const cardsDir = path.join(__dirname, 'cards');

async function validateSvg(filePath) {
  const xml = await fs.readFile(filePath, 'utf8');
  const errors = [];

  if (!xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')) {
    errors.push('Missing XML declaration');
  }
  if (!xml.includes('<svg ') || !xml.trim().endsWith('</svg>')) {
    errors.push('Missing <svg> root or closing </svg>');
  }
  if (/<script[\s>]/i.test(xml)) {
    errors.push('Contains forbidden <script> tag');
  }
  if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(xml)) {
    errors.push('Contains unescaped & character');
  }
  if (!xml.includes('prefers-reduced-motion')) {
    errors.push('Missing prefers-reduced-motion media query');
  }
  if (!xml.includes('data:font/woff2;base64,')) {
    errors.push('Missing embedded base64 JetBrains Mono woff2 font');
  }

  // Basic tag balance check for <g>, <svg>, <style>, <title>
  for (const tag of ['svg', 'style', 'title']) {
    const opens = (xml.match(new RegExp(`<${tag}[\\s>]`, 'g')) || []).length;
    const closes = (xml.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    if (opens !== closes) {
      errors.push(`Unbalanced <${tag}> tags: ${opens} open vs ${closes} close`);
    }
  }

  return errors;
}

async function main() {
  const files = (await fs.readdir(cardsDir)).filter((f) => f.endsWith('.svg')).sort();
  if (files.length === 0) {
    throw new Error('No SVG files found in profile/cards/');
  }

  let failed = 0;
  for (const f of files) {
    const errs = await validateSvg(path.join(cardsDir, f));
    if (errs.length > 0) {
      failed++;
      console.error(`FAIL ${f}: ${errs.join('; ')}`);
    } else {
      console.log(`OK   ${f}`);
    }
  }

  const readme = await fs.readFile(path.join(rootDir, 'README.md'), 'utf8');
  const imgs = readme.match(/<img\s[^>]*>/g) || [];
  const missingAlt = imgs.filter((tag) => !/alt="[^"]+"/.test(tag));
  if (missingAlt.length > 0) {
    failed++;
    console.error(`FAIL README.md: ${missingAlt.length} <img> tag(s) missing alt text`);
  } else {
    console.log(`OK   README.md (${imgs.length} images with alt text)`);
  }

  if (failed > 0) {
    process.exit(1);
  }
  console.log(`\nAll ${files.length} SVG cards and README.md passed validation!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
