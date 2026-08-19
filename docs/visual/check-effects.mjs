#!/usr/bin/env node
/**
 * 动效实现静态校验（视觉验证用，零依赖）。
 *
 * 读取 src/client.js：
 *   1. 从 injectStyles 提取全部动效 CSS 字符串并拼接，做静态校验：
 *      - 花括号配对（{ } 数量一致、无嵌套错误）；
 *      - @keyframes 定义齐全：skin-kenburns / skin-neon-drift / skin-neon-scan；
 *      - #dsh-skin-neon 容器：position:fixed、inset:0、z-index:-1、
 *        pointer-events:none、overflow:hidden；
 *      - 光斑：两个（-a 霓虹品红 #ff2d95 / -b 电光青 #00e5ff）、
 *        mix-blend-mode:screen、animation 引用 skin-neon-drift；
 *      - 扫描线：animation 引用 skin-neon-scan、青色渐变；
 *      - 壁纸缓动：body[data-ds-skin-effects="on"] #dsh-skin-wallpaper
 *        animation 引用 skin-kenburns；
 *      - 无外部 url() 引用（霓虹段）、无 @import；
 *   2. 校验 syncEffects 逻辑（源码检查）：
 *      - 仅 family===NEON_FAMILY 且 effects.enabled && effects.neon 时挂载霓虹层；
 *      - body[data-ds-skin-effects] on/off 正确；
 *      - NEON_FAMILY === 'cyberpunk'。
 *   3. 已知观察项输出（不阻断）：全局过渡选择器是否出现 `body body` 冗余。
 *
 * 用法：node docs/visual/check-effects.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const src = readFileSync(join(ROOT, 'src', 'client.js'), 'utf8');
const constants = readFileSync(join(ROOT, 'src', 'shared', 'constants.js'), 'utf8');

let failures = 0;
const fail = (msg) => {
  failures++;
  console.log(`  ✗ ${msg}`);
};
const ok = (msg) => console.log(`  ✓ ${msg}`);

console.log('══════════════ 动效 CSS 静态校验 ══════════════');

/* 1. 提取 injectStyles 的 css 数组（const css = [ ... ].join('\n') 块内的单引号字符串） */
const cssBlock = /const css\s*=\s*\[([\s\S]*?)\]\s*\.join\('\\n'\)/.exec(src);
if (!cssBlock) {
  console.log('  ✗ 找不到 const css = [...] 块');
  process.exit(1);
}
const items = [...cssBlock[1].matchAll(/`([^`]*)`|'([^']*)'/g)].map((m) => m[1] ?? m[2]);
// 源码模板占位符替换（injectStyles 里用了 ${WALLPAPER_ID} / ${NEON_ID} 模板变量）
const css = items.join('\n').replace(/\$\{WALLPAPER_ID\}/g, 'dsh-skin-wallpaper').replace(/\$\{NEON_ID\}/g, 'dsh-skin-neon');

/* 花括号配对 */
const opens = (css.match(/\{/g) ?? []).length;
const closes = (css.match(/\}/g) ?? []).length;
if (opens !== closes) fail(`花括号不配对：{ ×${opens} vs } ×${closes}`);
else ok(`花括号配对：{ ×${opens} = } ×${closes}`);

/* 括号嵌套合理性：逐字符扫描，深度不得为负 */
let depth = 0;
let minDepth = 0;
for (const ch of css) {
  if (ch === '{') depth++;
  else if (ch === '}') depth--;
  minDepth = Math.min(minDepth, depth);
}
if (minDepth < 0) fail(`花括号顺序错误（闭合先于开启，最小深度 ${minDepth}）`);
else ok('花括号顺序正确（无提前闭合）');

/* @keyframes 定义齐全 */
for (const name of ['skin-kenburns', 'skin-neon-drift', 'skin-neon-scan']) {
  if (new RegExp(`@keyframes\\s+${name}\\s*\\{`).test(css)) ok(`@keyframes ${name} 已定义`);
  else fail(`缺少 @keyframes ${name}`);
}

/* @keyframes 使用方引用正确 */
const uses = [
  ['壁纸缓动', 'skin-kenburns', `body[data-ds-skin-effects="on"] #dsh-skin-wallpaper`],
  ['光斑 A（霓虹品红）', 'skin-neon-drift', `.skin-neon-orb-a`],
  ['光斑 B（电光青）', 'skin-neon-drift', `.skin-neon-orb-b`],
  ['扫描线', 'skin-neon-scan', `.skin-neon-scan`]
];
for (const [label, kf, sel] of uses) {
  const re = new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{[^}]*animation\\s*:[^;]*${kf}`);
  if (re.test(css)) ok(`${label}（${sel}）animation 引用 ${kf}`);
  else fail(`${label}（${sel}）未找到 animation: … ${kf}`);
}

/* #dsh-skin-neon 容器属性 */
const neonRule = /#dsh-skin-neon\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
for (const [prop, val] of [
  ['position', 'fixed'],
  ['z-index', '-1'],
  ['pointer-events', 'none'],
  ['overflow', 'hidden']
]) {
  if (new RegExp(`${prop}\\s*:\\s*${val}`).test(neonRule)) ok(`#dsh-skin-neon ${prop}: ${val}`);
  else fail(`#dsh-skin-neon 缺 ${prop}: ${val}`);
}
if (new RegExp(`inset\\s*:\\s*0`).test(neonRule)) ok('#dsh-skin-neon inset: 0');
else fail('#dsh-skin-neon 缺 inset: 0');

/* 光斑颜色与混色模式 */
if (/#ff2d95/.test(css)) ok('霓虹品红 #ff2d95（orb-a）');
else fail('缺霓虹品红 #ff2d95');
if (/#00e5ff/.test(css)) ok('电光青 #00e5ff（orb-b / 扫描线）');
else fail('缺电光青 #00e5ff');
if (/mix-blend-mode\s*:\s*screen/.test(css)) ok('mix-blend-mode: screen（发光叠加）');
else fail('缺 mix-blend-mode: screen');

/* 无外部引用 */
if (/url\(/.test(css)) fail('CSS 含外部 url() 引用（霓虹/壁纸层应无图片依赖）');
else ok('无外部 url() 引用');
if (/@import/.test(css)) fail('CSS 含 @import');
else ok('无 @import');

/* 全局过渡选择器观察项 */
console.log('  ── 全局过渡选择器 ──');
const transition = /([^{}]*)\{[^}]*transition\s*:[^}]*\}/g;
let foundTransition = false;
for (const m of css.matchAll(transition)) {
  const sel = m[1].trim();
  if (!sel.includes('transition')) {
    foundTransition = true;
    if (/body\[data-ds-skin-effects="on"\]\s*body\[data-ds-skin-effects="on"\]/.test(sel)) {
      console.log('  ⚠ 观察项：全局过渡选择器出现冗余的 "body body"（' + sel.trim() + '）—— HTML 中 body 不能嵌套 body，此选择器永不命中，过渡实际不生效；正确写法应为 body[data-ds-skin-effects="on"] *');
    } else {
      ok(`全局过渡选择器：${sel.trim()}`);
    }
  }
}
if (!foundTransition) console.log('  ⚠ 未找到 transition 规则');

console.log('══════════════ syncEffects 逻辑校验（源码检查） ══════════════');

/* NEON_FAMILY 常量（定义在 constants.js，client.js 导入使用） */
const neonFamily = /export const NEON_FAMILY\s*=\s*'([^']+)'/.exec(constants);
if (neonFamily && neonFamily[1] === 'cyberpunk') ok(`NEON_FAMILY = '${neonFamily[1]}'（仅此家族挂霓虹层）`);
else fail(`NEON_FAMILY 异常: ${neonFamily?.[1] ?? '未找到'}`);
if (/import\s*\{[^}]*NEON_FAMILY/.test(src)) ok('client.js 导入 NEON_FAMILY 并用于 syncEffects');
else fail('client.js 未导入 NEON_FAMILY');

/* syncEffects 函数体 */
const syncBody = /function syncEffects\(prefs\)\s*\{([\s\S]*?)\n\}/.exec(src)?.[1] ?? '';
const checks = [
  ['动效总开关', /enabled\s*=\s*prefs\.effects\?\.enabled\s*!==\s*false/],
  ['霓虹三层条件（enabled && neon && family===NEON_FAMILY）', /neonOn\s*=\s*enabled\s*&&\s*prefs\.effects\?\.neon\s*!==\s*false\s*&&\s*prefs\.family\s*===\s*NEON_FAMILY/],
  ['data 属性 on/off', /document\.body\.dataset\.dsSkinEffects\s*=\s*enabled\s*\?\s*'on'\s*:\s*'off'/],
  ['开启时挂载霓虹层', /neonOn\s*\)\s*\{[\s\S]*?neonEl\(\)/],
  ['关闭时移除霓虹层', /document\.getElementById\(NEON_ID\)\?\.remove\(\)/]
];
for (const [label, re] of checks) {
  if (re.test(syncBody)) ok(label);
  else fail(label);
}

/* neonEl 结构：两个光斑 + 扫描线 */
const neonElBody = /function neonEl\(\)\s*\{([\s\S]*?)\n\}/.exec(src)?.[1] ?? '';
for (const cls of ['skin-neon-orb skin-neon-orb-a', 'skin-neon-orb skin-neon-orb-b', 'skin-neon-scan']) {
  if (neonElBody.includes(`'${cls}'`)) ok(`neonEl 创建 ${cls}`);
  else fail(`neonEl 缺 ${cls}`);
}

console.log(failures === 0 ? '\n动效静态校验：全部通过 ✅' : `\n动效静态校验：${failures} 项未通过 ✗`);
process.exit(failures === 0 ? 0 : 1);
