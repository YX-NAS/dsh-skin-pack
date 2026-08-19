#!/usr/bin/env node
/**
 * Cyberpunk 家族派生核验脚本（视觉验证用，零依赖）。
 *
 * 打印：
 *   1. cyberpunk light/dark 两套原语 + familyRoles 全部角色；
 *   2. TOKEN_ROLES 映射的全部 89 个 token 值 + 任务指定 6 个关键 token；
 *   3. 关键对比度（WCAG 相对亮度比），逐项对照赛博朋克参考基准。
 *
 * 用法：node docs/visual/derive-cyberpunk.mjs
 */
import { FAMILIES, familyRoles, TOKEN_ROLES } from '../../src/themes/palettes.js';
import { luminance, parseColor, toHex, alpha } from '../../src/shared/color.js';

const family = FAMILIES.cyberpunk;

/** 对比度比（WCAG）：(L1+0.05)/(L2+0.05)，L1≥L2。支持 rgba（按 alpha 合成到白底）。 */
function contrast(fg, bg) {
  const lum = (c) => {
    const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(c);
    if (!m) return luminance(c);
    const a = Number(m[4]);
    const fgC = { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
    const blended = {
      r: fgC.r * a + 255 * (1 - a),
      g: fgC.g * a + 255 * (1 - a),
      b: fgC.b * a + 255 * (1 - a)
    };
    return luminance(toHex(blended));
  };
  const l1 = lum(fg);
  const l2 = lum(bg);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

function hexToRgba(color, a) {
  const c = parseColor(color);
  if (!c) return color;
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${a})`;
}

const flag = (r, th = 3) => (r >= 4.5 ? '✓' : r >= th ? '△' : '✗');

console.log('══════════════ cyberpunk 家族 · 原语 ══════════════');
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

console.log('\n══════════════ 任务指定 6 个关键 token ══════════════');
const KEY_TOKENS = [
  '--dsw-alias-brand-primary',
  '--dsw-specific-sidebar-fill',
  '--dsw-specific-bubble',
  '--dsw-alias-state-success-primary',
  '--dsw-alias-bg-base',
  '--dsw-alias-label-primary'
];
for (const scheme of ['light', 'dark']) {
  console.log(`\n── ${scheme} ──`);
  const roles = familyRoles(family, scheme);
  for (const token of KEY_TOKENS) {
    console.log(`${token.padEnd(48)} ${roles[TOKEN_ROLES[token]]}`);
  }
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

const L = familyRoles(family, 'light');
const D = familyRoles(family, 'dark');

console.log('\n══════════════ 关键对比度（cyberpunk · light） ══════════════');
const rowsL = [
  ['text vs bg(面板底)', L.text, L.bg],
  ['text vs surface(内容白)', L.text, L.surface],
  ['text vs sidebar(侧边栏)', L.text, L.sidebar],
  ['text vs bubble(气泡上文字)', L.text, L.bubble],
  ['subtext vs surface', L.subtext, L.surface],
  ['subtext vs sidebar', L.subtext, L.sidebar],
  ['subtext vs bubble', L.subtext, L.bubble],
  ['muted vs surface(三级文字)', L.muted, L.surface],
  ['onBrand vs brand(主按钮白字)', L.onBrand, L.brand],
  ['onBrand vs brandHover(主按钮hover)', L.onBrand, L.brandHover],
  ['ok 荧光绿 vs surface(状态点可辨)', L.ok, L.surface],
  ['warn 荧光琥珀 vs surface', L.warn, L.surface],
  ['err 霓虹红 vs surface', L.err, L.surface],
  ['textBrand vs surface(品牌文字)', L.textBrand, L.surface],
  ['caption vs surface(说明文字)', L.caption, L.surface]
];
for (const [label, fg, bg] of rowsL) {
  const r = contrast(fg, bg);
  const f = r >= 4.5 ? '✓' : r >= 3 ? '△' : '✗';
  console.log(`${label.padEnd(38)} ${r.toFixed(2)}  ${f}`);
}
// rgba 合成边框
const borderOnSurface = contrast(hexToRgba(L.text, 0.1), L.surface);
console.log(`border2(rgba 0.1) vs surface${' '.repeat(19)} ${borderOnSurface.toFixed(3)}（0.1 alpha 边框 ≈ 合成色差）`);

console.log('\n══════════════ 关键对比度（cyberpunk · dark） ══════════════');
const rowsD = [
  ['text vs bg(近黑蓝)', D.text, D.bg],
  ['text vs surface', D.text, D.surface],
  ['text vs sidebar(夜城侧边栏)', D.text, D.sidebar],
  ['text vs bubble(气泡上文字)', D.text, D.bubble],
  ['subtext vs surface', D.subtext, D.surface],
  ['subtext vs sidebar', D.subtext, D.sidebar],
  ['subtext vs bubble', D.subtext, D.bubble],
  ['muted vs surface(三级文字)', D.muted, D.surface],
  ['onBrand vs brand(主按钮白字)', D.onBrand, D.brand],
  ['onBrand vs brandHover', D.onBrand, D.brandHover],
  ['ok 荧光绿 vs surface(状态点可辨)', D.ok, D.surface],
  ['warn 荧光琥珀 vs surface', D.warn, D.surface],
  ['err 霓虹红 vs surface', D.err, D.surface],
  ['textBrand vs surface(品牌文字)', D.textBrand, D.surface],
  ['caption vs surface(说明文字)', D.caption, D.surface]
];
for (const [label, fg, bg] of rowsD) {
  const r = contrast(fg, bg);
  const f = r >= 4.5 ? '✓' : r >= 3 ? '△' : '✗';
  console.log(`${label.padEnd(38)} ${r.toFixed(2)}  ${f}`);
}
const borderOnSurfaceD = contrast(hexToRgba(D.text, 0.16), D.surface);
console.log(`border2(rgba 0.16) vs surface${' '.repeat(18)} ${borderOnSurfaceD.toFixed(3)}（0.16 alpha 边框 ≈ 合成色差）`);
