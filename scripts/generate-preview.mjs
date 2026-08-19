#!/usr/bin/env node
/**
 * dsh-skin-pack 预览图生成器（零依赖）。
 *
 * 从 src/themes/palettes.js 的真实家族色值生成 docs/preview.svg：
 * 一张展示 3 家族 × 浅/深 色板的宣传 banner。改色板后重跑即可同步。
 *
 * 用法：node scripts/generate-preview.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, familyRoles } from '../src/themes/palettes.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** 保留 3 位小数的 RGB 字符串（SVG fill）。 */
function rgb(color) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (!hex) return color;
  const n = parseInt(hex[1], 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

const W = 1280;
const H = 420;
const CARD_W = 356;
const CARD_H = 240;
const GAP = 24;
const startX = 56;
const startY = 128;

const cards = [];
let cx = startX;
for (const [fid, family] of Object.entries(FAMILIES)) {
  for (const scheme of ['light', 'dark']) {
    const roles = familyRoles(family, scheme);
    cards.push({
      fid,
      scheme,
      label: `${family.label.zh} · ${scheme === 'light' ? '浅色' : '深色'}`,
      bg: roles.bg,
      surface: roles.surface,
      text: roles.text,
      brand: roles.brand,
      border: roles.border2
    });
  }
  cx += CARD_W + GAP;
}
// 三列布局：每家族一列（浅色在上、深色在下）
const columnX = {};
['aurora', 'amber', 'mono'].forEach((fid, i) => {
  columnX[fid] = startX + i * (CARD_W + GAP);
});

let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="-apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#10141d"/>
      <stop offset="1" stop-color="#1b2230"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <text x="${startX}" y="52" fill="#f2f4f8" font-size="34" font-weight="700">dsh-skin-pack</text>
  <text x="${startX}" y="82" fill="#9aa4b8" font-size="17">DSH Web 皮肤插件 · 3 主题家族 × 浅深双模式 × 强调色 × 壁纸 × 区域背景</text>
  <text x="${startX}" y="108" fill="#5b8cff" font-size="14">github.com/YX-NAS/dsh-skin-pack</text>
`;

for (const [fid, family] of Object.entries(FAMILIES)) {
  const x = columnX[fid];
  const schemeL = familyRoles(family, 'light');
  const schemeD = familyRoles(family, 'dark');
  const paint = (roles, y) => {
    const cards = [
      { label: '背景', c: roles.bg },
      { label: '表面', c: roles.surface },
      { label: '气泡', c: roles.bubble },
      { label: '品牌', c: roles.brand }
    ];
    let inner = '';
    cards.forEach((card, i) => {
      inner += `<rect x="${x + 16 + i * 72}" y="${y + 52}" width="56" height="56" rx="10" fill="${rgb(card.c)}" stroke="${rgb(roles.border3)}"/>`;
      inner += `<text x="${x + 16 + i * 72 + 28}" y="${y + 132}" fill="${rgb(roles.muted)}" font-size="11" text-anchor="middle">${card.label}</text>`;
    });
    inner += `<rect x="${x + 16}" y="${y + 148}" width="324" height="26" rx="6" fill="${rgb(roles.surface)}" stroke="${rgb(roles.border2)}"/>`;
    inner += `<rect x="${x + 16}" y="${y + 148}" width="140" height="26" rx="6" fill="${rgb(roles.brand)}"/>`;
    inner += `<text x="${x + 16 + 70}" y="${y + 165}" fill="${rgb(roles.onBrand)}" font-size="12" text-anchor="middle">主要操作</text>`;
    inner += `<text x="${x + 16 + 236}" y="${y + 165}" fill="${rgb(roles.subtext)}" font-size="12" text-anchor="middle">${family.label.zh}</text>`;
    return inner;
  };
  svg += `<g>`;
  // 浅色卡
  svg += `<rect x="${x}" y="${startY}" width="${CARD_W}" height="${CARD_H}" rx="16" fill="${rgb(schemeL.surface)}" stroke="${rgb(schemeL.border2)}"/>`;
  svg += `<text x="${x + 16}" y="${startY + 32}" fill="${rgb(schemeL.text)}" font-size="15" font-weight="600">${family.label.zh} · 浅色</text>`;
  svg += paint(schemeL, startY);
  // 深色卡
  svg += `<rect x="${x}" y="${startY + CARD_H + GAP}" width="${CARD_W}" height="${CARD_H}" rx="16" fill="${rgb(schemeD.surface)}" stroke="${rgb(schemeD.border2)}"/>`;
  svg += `<text x="${x + 16}" y="${startY + CARD_H + GAP + 32}" fill="${rgb(schemeD.text)}" font-size="15" font-weight="600">${family.label.zh} · 深色</text>`;
  svg += paint(schemeD, startY + CARD_H + GAP);
  svg += `</g>`;
}

svg += `\n</svg>\n`;

const out = join(ROOT, 'docs', 'preview.svg');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, svg);
console.log(`generated ${out} (${svg.length} bytes)`);
