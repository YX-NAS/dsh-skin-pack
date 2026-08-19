#!/usr/bin/env node
/**
 * QQ2008 家族派生核验脚本（视觉验证用，零依赖）。
 *
 * 打印：
 *   1. qq2008 light/dark 两套原语 + familyRoles 全部角色；
 *   2. TOKEN_ROLES 映射的全部 89 个 token 值；
 *   3. 关键对比度（WCAG 相对亮度比）。
 *
 * 用法：node docs/visual/derive-qq2008.mjs
 */
import { FAMILIES, familyRoles, TOKEN_ROLES } from '../../src/themes/palettes.js';
import { luminance, parseColor, toHex, alpha } from '../../src/shared/color.js';

const family = FAMILIES.qq2008;

/** 对比度比（WCAG）：(L1+0.05)/(L2+0.05)，L1≥L2。支持 rgba（按 alpha 合成到白/黑底）。 */
function contrast(fg, bg) {
  const lum = (c, base) => {
    const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(c);
    if (!m) return luminance(c);
    const a = Number(m[4]);
    const over = parseColor(base);
    const fgC = { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
    const blended = {
      r: fgC.r * a + over.r * (1 - a),
      g: fgC.g * a + over.g * (1 - a),
      b: fgC.b * a + over.b * (1 - a)
    };
    return luminance(toHex(blended));
  };
  const l1 = lum(fg, '#ffffff');
  const l2 = lum(bg, '#ffffff');
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

function hexToRgba(color, a) {
  const c = parseColor(color);
  if (!c) return color;
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${a})`;
}

console.log('══════════════ qq2008 家族 · 原语 ══════════════');
for (const scheme of ['light', 'dark']) {
  console.log(`\n── ${scheme} ──`);
  console.log(JSON.stringify(family[scheme], null, 2));
}

console.log('\n══════════════ familyRoles 全部角色 ══════════════');
for (const scheme of ['light', 'dark']) {
  console.log(`\n── ${scheme} ──`);
  const roles = familyRoles(family, scheme);
  for (const [k, v] of Object.entries(roles)) console.log(`${k.padEnd(22)} ${v}`);
}

console.log('\n══════════════ TOKEN_ROLES → 89 token 值 ══════════════');
for (const scheme of ['light', 'dark']) {
  console.log(`\n── ${scheme} ──`);
  const roles = familyRoles(family, scheme);
  let count = 0;
  for (const [token, role] of Object.entries(TOKEN_ROLES)) {
    console.log(`${token.padEnd(52)} ${roles[role]}`);
    count++;
  }
  console.log(`token 数：${count}`);
}

console.log('\n══════════════ 关键对比度（QQ2008 · light） ══════════════');
const L = familyRoles(family, 'light');
const D = familyRoles(family, 'dark');
const rows = [
  ['text vs bg(面板底)', L.text, L.bg],
  ['text vs surface(内容白)', L.text, L.surface],
  ['text vs sidebar(侧边栏)', L.text, L.sidebar],
  ['subtext vs surface', L.subtext, L.surface],
  ['subtext vs sidebar', L.subtext, L.sidebar],
  ['muted vs surface', L.muted, L.surface],
  ['muted vs sidebar', L.muted, L.sidebar],
  ['onBrand vs brand', L.onBrand, L.brand],
  ['onBrand vs brandHover(主按钮hover)', L.onBrand, L.brandHover],
  ['bubble浅蓝 上文字(text) vs bubble', L.text, L.bubble],
  ['bubble浅蓝 上文字(subtext) vs bubble', L.subtext, L.bubble],
  ['border2 vs surface(细边框可辨)', L.border2, L.surface],
  ['border1 vs surface', L.border1, L.surface],
  ['text vs surface2', L.text, L.surface2],
  ['caption vs surface', L.caption, L.surface]
];
for (const [label, fg, bg] of rows) {
  const r = contrast(fg, bg);
  const flag = r >= 4.5 ? '✓' : r >= 3 ? '△' : '✗';
  console.log(`${label.padEnd(38)} ${r.toFixed(2)}  ${flag}`);
}
// rgba 合成到表面色
const borderOnSurface = contrast(hexToRgba(L.text, 0.1), L.surface);
console.log(`border2(rgba 0.1) vs surface${' '.repeat(19)} ${borderOnSurface.toFixed(3)}（0.1 alpha 边框 ≈ 合成色差）`);

console.log('\n══════════════ 关键对比度（QQ2008 · dark） ══════════════');
const rowsD = [
  ['text vs bg', D.text, D.bg],
  ['text vs surface', D.text, D.surface],
  ['text vs sidebar', D.text, D.sidebar],
  ['subtext vs surface', D.subtext, D.surface],
  ['subtext vs sidebar', D.subtext, D.sidebar],
  ['muted vs surface', D.muted, D.surface],
  ['onBrand vs brand', D.onBrand, D.brand],
  ['bubble 上 text vs bubble', D.text, D.bubble]
];
for (const [label, fg, bg] of rowsD) {
  const r = contrast(fg, bg);
  const flag = r >= 4.5 ? '✓' : r >= 3 ? '△' : '✗';
  console.log(`${label.padEnd(38)} ${r.toFixed(2)}  ${flag}`);
}
