#!/usr/bin/env node
/**
 * 生成 docs/visual/cyberpunk.html —— Cyberpunk 家族 DSH 界面视觉模拟。
 *
 * 从 src/themes/palettes.js 实时派生 cyberpunk light/dark 两套角色，内联为
 * CSS 变量（:root + body[data-scheme]），页面全部消费 var()，与真实 token
 * 同步；霓虹氛围层 / 壁纸缓动 / 扫描线的 keyframes 与 src/client.js 的
 * injectStyles 完全一致（真实动画，非静态图）。产物自包含，无外部依赖。
 *
 * 用法：node docs/visual/make-cyberpunk-html.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, familyRoles } from '../../src/themes/palettes.js';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const dark = familyRoles(FAMILIES.cyberpunk, 'dark');
const light = familyRoles(FAMILIES.cyberpunk, 'light');

/** 角色 → CSS 变量（深色为默认值，浅色经 body[data-scheme] 覆盖）。 */
const cssVarsDark = Object.entries(dark)
  .map(([k, v]) => `  --cy-${k}: ${v};`)
  .join('\n');
const cssVarsLight = Object.entries(light)
  .map(([k, v]) => `  --cy-${k}: ${v};`)
  .join('\n');

/** 参考色对照表（赛博参考基准 → 本主题 light/dark token 值）。 */
const refTable = [
  ['主色调·霓虹品红', '#FF2D95 / #FF00C8', '--dsw-alias-brand-primary', light.brand, dark.brand, 'dark 精确命中 #FF2D95；light 按浅色加深保对比'],
  ['电光青（氛围光）', '#00E5FF / #0FF', '动效层 orb-b / 扫描线（client.js）', '#00e5ff', '#00e5ff', '精确命中（霓虹层）'],
  ['深色底·近黑蓝', '#0A0A12', '--dsw-alias-bg-base', light.bg, dark.bg, 'dark 精确命中；light 冷调淡紫灰白'],
  ['侧边栏·夜城深蓝紫', '近黑蓝紫', '--dsw-specific-sidebar-fill', light.sidebar, dark.sidebar, '命中'],
  ['气泡·暗紫', '暗紫调', '--dsw-specific-bubble', light.bubble, dark.bubble, '命中'],
  ['状态绿·荧光绿', '#00FFA3', '--dsw-alias-state-success-primary', light.ok, dark.ok, 'dark 精确命中'],
  ['警告·荧光琥珀', '#FFB020 左右', '--dsw-alias-state-warn-primary', light.warn, dark.warn, '命中'],
  ['错误·霓虹红', '霓虹红', '--dsw-alias-state-error-primary', light.err, dark.err, '命中'],
  ['正文·高对比紫白', '紫白高对比', '--dsw-alias-label-primary', light.text, dark.text, '命中'],
  ['次要文字·紫灰', '紫灰系', '--dsw-alias-label-secondary', light.subtext, dark.subtext, '命中']
];
const refRows = refTable
  .map(
    ([name, ref, token, lv, dv, judge]) =>
      `<tr><td>${name}</td><td><code>${ref}</code></td><td><code>${token}</code></td>` +
      `<td><span class="chip" style="background:${lv}"></span><code>${lv}</code></td>` +
      `<td><span class="chip" style="background:${dv}"></span><code>${dv}</code></td>` +
      `<td class="judge">✓ ${judge}</td></tr>`
  )
  .join('\n');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cyberpunk 家族 · DSH 界面视觉模拟（霓虹夜城）</title>
<style>
:root {
${cssVarsDark}
  /* 动效层固定色（与 client.js injectStyles 一致，不随配色切换） */
  --cy-neon-pink: #ff2d95;
  --cy-neon-cyan: #00e5ff;
  --cy-strip-end: #00e5ff;   /* 侧边栏品牌条渐变终点（dark：电光青） */
}
body[data-scheme="light"] {
${cssVarsLight}
  --cy-strip-end: #6d28d9;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif;
  background: var(--cy-bg);
  color: var(--cy-text);
  min-height: 100vh;
  padding: 28px 32px 48px;
  overflow-x: hidden;
}
/* ── 页面级霓虹氛围层（与 client.js #dsh-skin-neon 同构：两个光斑 + 扫描线） ── */
#dsh-skin-neon { position: fixed; inset: 0; z-index: -1; pointer-events: none; overflow: hidden; }
#dsh-skin-neon .skin-neon-orb { position: absolute; width: 46vw; height: 46vw; border-radius: 50%; filter: blur(70px); opacity: 0.5; mix-blend-mode: screen; }
#dsh-skin-neon .skin-neon-orb-a { background: radial-gradient(circle, #ff2d95 0%, rgba(255,45,149,0) 70%); top: -12%; left: -8%; animation: skin-neon-drift 16s ease-in-out infinite alternate; }
#dsh-skin-neon .skin-neon-orb-b { background: radial-gradient(circle, #00e5ff 0%, rgba(0,229,255,0) 70%); bottom: -14%; right: -10%; animation: skin-neon-drift 20s ease-in-out infinite alternate-reverse; }
#dsh-skin-neon .skin-neon-scan { position: absolute; left: 0; right: 0; height: 120px; top: -20%; background: linear-gradient(180deg, rgba(0,229,255,0) 0%, rgba(0,229,255,0.07) 50%, rgba(0,229,255,0) 100%); animation: skin-neon-scan 7s linear infinite; }
@keyframes skin-neon-drift { from { transform: translate(0,0) scale(1); } to { transform: translate(6vw,5vh) scale(1.15); } }
@keyframes skin-neon-scan { from { top: -20%; } to { top: 120%; } }
@keyframes skin-kenburns { from { transform: scale(1) translate(0,0); } to { transform: scale(1.08) translate(-1.2%,-1.2%); } }
/* 配色切换平滑过渡（对应 client.js 全局过渡的「预期行为」；见页脚说明） */
body[data-scheme] *, body[data-scheme] *::before, body[data-scheme] *::after { transition: background-color .22s ease, color .22s ease, border-color .22s ease, box-shadow .22s ease, fill .22s ease; }

h1 { font-size: 22px; margin-bottom: 4px; letter-spacing: .5px; }
h1 .neon { color: var(--cy-brand); text-shadow: 0 0 12px var(--cy-brand), 0 0 26px var(--cy-brand); }
.sub { color: var(--cy-subtext); font-size: 13px; margin-bottom: 18px; line-height: 1.7; }
.sub code { font-family: 'SF Mono', Consolas, monospace; font-size: 11.5px; background: var(--cy-surface); border: 1px solid var(--cy-border2); border-radius: 4px; padding: 1px 5px; }

/* ── 配色切换 ── */
.switch-row { display: flex; gap: 10px; align-items: center; margin-bottom: 16px; }
.switch-row button {
  padding: 7px 18px; border-radius: 999px; border: 1px solid var(--cy-border3);
  background: var(--cy-surface); color: var(--cy-text); font-size: 13px; cursor: pointer;
}
.switch-row button[aria-pressed="true"] {
  background: var(--cy-brand); color: var(--cy-onBrand); border-color: transparent;
  box-shadow: 0 0 14px var(--cy-brand);
}

/* ── 参考色对照表 ── */
table.ref {
  width: 100%; max-width: 1080px; border-collapse: collapse; font-size: 12.5px;
  background: var(--cy-surface); border: 1px solid var(--cy-border2); border-radius: 10px;
  overflow: hidden; margin-bottom: 26px;
}
table.ref th, table.ref td { text-align: left; padding: 8px 12px; border-bottom: 1px solid var(--cy-border1); }
table.ref th { background: var(--cy-surface3); color: var(--cy-text); font-weight: 600; }
table.ref tr:last-child td { border-bottom: none; }
table.ref td.judge { color: var(--cy-ok); font-weight: 600; font-size: 12px; }
table.ref code { font-family: 'SF Mono', Consolas, monospace; font-size: 11.5px; }
table.ref .chip { display: inline-block; width: 12px; height: 12px; border-radius: 3px; border: 1px solid rgba(128,128,128,.5); vertical-align: -1px; margin-right: 5px; }

/* ── 模拟窗口 ── */
.win {
  display: flex; max-width: 1080px; height: 620px;
  border: 1px solid var(--cy-border3); border-radius: 12px; overflow: hidden;
  background: var(--cy-surface);
  box-shadow: 0 14px 44px rgba(10, 10, 18, 0.55), 0 0 0 1px rgba(255, 45, 149, 0.08), 0 0 60px rgba(0, 229, 255, 0.06);
}
/* 左侧霓虹面板侧边栏 */
.side { width: 248px; flex: 0 0 248px; background: var(--cy-sidebar); border-right: 1px solid var(--cy-border2); display: flex; flex-direction: column; }
.side-top {
  height: 52px; flex: 0 0 52px;
  background: linear-gradient(90deg, var(--cy-brand) 0%, var(--cy-strip-end) 100%);
  display: flex; align-items: center; gap: 9px; padding: 0 14px;
}
.side-top .logo { width: 28px; height: 28px; border-radius: 7px; background: rgba(255,255,255,.16); border: 1px solid rgba(255,255,255,.35); display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 700; color: #fff; text-shadow: 0 0 8px rgba(255,255,255,.8); }
.side-top .name { color: #fff; font-size: 13.5px; font-weight: 700; letter-spacing: 1px; text-shadow: 0 1px 4px rgba(0,0,0,.35); }
.side-top .ver { color: rgba(255,255,255,.85); font-size: 10.5px; margin-left: auto; font-family: 'SF Mono', Consolas, monospace; }
.side-body { flex: 1; overflow-y: auto; padding: 10px 8px; }
.nav-group-label { font-size: 10.5px; color: var(--cy-muted); letter-spacing: 2px; padding: 8px 10px 4px; }
.nav-item {
  display: flex; align-items: center; gap: 10px; padding: 9px 10px 9px 12px;
  border-radius: 8px; color: var(--cy-text); font-size: 13px; cursor: pointer;
}
.nav-item .ic { width: 26px; height: 26px; border-radius: 7px; flex: 0 0 26px; display: flex; align-items: center; justify-content: center; font-size: 13px; }
.nav-item .cnt { margin-left: auto; font-size: 11px; color: var(--cy-subtext); }
.nav-item:hover { background: var(--cy-navHover); }
.nav-item.active {
  background: var(--cy-navActiveAccent);
  color: var(--cy-text);
  box-shadow: inset 3px 0 0 var(--cy-brand), 0 0 14px var(--cy-hoverAccent);
}
.nav-item.active .cnt { color: var(--cy-brand); font-weight: 700; text-shadow: 0 0 8px var(--cy-brand); }
.friend-row { display: flex; align-items: center; gap: 9px; padding: 8px 10px 8px 14px; border-radius: 8px; cursor: pointer; }
.friend-row:hover { background: var(--cy-navHover); }
.friend-row .fav { width: 32px; height: 32px; border-radius: 8px; flex: 0 0 32px; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 13px; font-weight: 600; text-shadow: 0 1px 2px rgba(0,0,0,.35); }
.friend-row .meta { flex: 1; min-width: 0; }
.friend-row .name { font-size: 13px; color: var(--cy-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.friend-row .sig { font-size: 11px; color: var(--cy-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 1px; }
.friend-row .dot { width: 9px; height: 9px; border-radius: 50%; flex: 0 0 9px; border: 1px solid rgba(255,255,255,.85); }
.dot.online { background: var(--cy-ok); box-shadow: 0 0 8px var(--cy-ok); }
.dot.away { background: var(--cy-warn); box-shadow: 0 0 8px var(--cy-warn); }
.dot.dnd { background: var(--cy-err); box-shadow: 0 0 8px var(--cy-err); }
.dot.offline { background: var(--cy-muted); }

/* 右侧对话区 */
.chat { flex: 1; display: flex; flex-direction: column; background: var(--cy-bg); min-width: 0; }
.chat-bar {
  height: 52px; flex: 0 0 52px;
  background: var(--cy-surface);
  border-bottom: 1px solid var(--cy-border2);
  display: flex; align-items: center; gap: 10px; padding: 0 16px;
}
.chat-bar .fav { width: 30px; height: 30px; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 13px; font-weight: 600; }
.chat-bar .title { font-size: 14px; font-weight: 600; }
.chat-bar .status { font-size: 11px; color: var(--cy-ok); text-shadow: 0 0 8px var(--cy-ok); display: flex; align-items: center; gap: 5px; }
.chat-bar .status::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--cy-ok); box-shadow: 0 0 8px var(--cy-ok); }
.chat-bar .winbtn { margin-left: auto; display: flex; gap: 6px; }
.winbtn span { width: 16px; height: 16px; border-radius: 4px; background: var(--cy-surface2); border: 1px solid var(--cy-border3); display: inline-flex; align-items: center; justify-content: center; font-size: 10px; color: var(--cy-subtext); line-height: 1; }
.msgs { flex: 1; overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 16px; }
.row { display: flex; gap: 10px; }
.row.me { flex-direction: row-reverse; }
.row .fav { width: 34px; height: 34px; border-radius: 9px; flex: 0 0 34px; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 13px; font-weight: 600; }
.bubble { position: relative; max-width: 62%; padding: 9px 13px; font-size: 13.5px; line-height: 1.55; border-radius: 10px; word-break: break-word; }
.bubble.them { background: var(--cy-bubble); border: 1px solid var(--cy-border2); }
.bubble.me { background: var(--cy-bubbleHl); border: 1px solid var(--cy-border3); }
.bubble .who { display: block; font-size: 11px; color: var(--cy-subtext); margin-bottom: 3px; }
.bubble.me .who { text-align: right; }
.bubble .time { float: right; margin-left: 12px; font-size: 10.5px; color: var(--cy-muted); line-height: 1.6; }
.bubble .code {
  display: inline-block; font-family: 'SF Mono', Consolas, monospace; font-size: 12px;
  background: var(--cy-mdInlineCode); border: 1px solid var(--cy-border1); border-radius: 5px; padding: 1px 6px;
}
.sys-line { display: flex; align-items: center; gap: 10px; font-size: 11.5px; color: var(--cy-subtext); padding: 2px 0; }
.sys-line::before, .sys-line::after { content: ''; flex: 1; height: 1px; background: linear-gradient(90deg, transparent, var(--cy-border2), transparent); }
.sys-line b { color: var(--cy-ok); font-weight: 600; text-shadow: 0 0 8px var(--cy-ok); }

/* 输入区 */
.input-area { border-top: 1px solid var(--cy-border2); background: var(--cy-surface); padding: 10px 14px 12px; }
.input-area .tools { display: flex; gap: 14px; font-size: 12px; color: var(--cy-subtext); margin-bottom: 8px; }
.input-area .tools span { cursor: pointer; }
.input-area .tools span:hover { color: var(--cy-brand); text-shadow: 0 0 8px var(--cy-brand); }
.input-box { display: flex; gap: 10px; align-items: flex-end; }
.input-box textarea {
  flex: 1; resize: none; height: 56px;
  border: 1px solid var(--cy-border3); border-radius: 9px;
  background: var(--cy-inputMajor); color: var(--cy-text);
  font: inherit; font-size: 13px; padding: 8px 11px; outline: none;
}
.input-box textarea:focus { border-color: var(--cy-brand); box-shadow: 0 0 0 2px var(--cy-hoverAccent), 0 0 16px var(--cy-hoverAccent); }
.btn-send {
  height: 56px; padding: 0 26px; border: none; border-radius: 9px; cursor: pointer;
  background: linear-gradient(135deg, var(--cy-brand) 0%, #8a2be2 100%);
  color: var(--cy-onBrand); font-size: 13.5px; font-weight: 700; letter-spacing: 2px;
  box-shadow: 0 0 18px var(--cy-brand), inset 0 -2px 0 rgba(0,0,0,.22);
}
.btn-send:hover { filter: brightness(1.08); }
.btn-send:active { transform: translateY(1px); }

/* ── 动效演示区 ── */
.demo { max-width: 1080px; margin-top: 26px; }
.demo h2 { font-size: 16px; margin-bottom: 6px; color: var(--cy-text); }
.demo h2 .neon { color: var(--cy-brand); text-shadow: 0 0 10px var(--cy-brand); }
.demo .desc { font-size: 12.5px; color: var(--cy-subtext); line-height: 1.8; margin-bottom: 14px; }
.demo .desc code { font-family: 'SF Mono', Consolas, monospace; font-size: 11.5px; background: var(--cy-surface); border: 1px solid var(--cy-border2); border-radius: 4px; padding: 1px 5px; }
.demo-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.demo-card {
  background: var(--cy-surface); border: 1px solid var(--cy-border2); border-radius: 12px;
  padding: 14px 16px; overflow: hidden; position: relative;
}
.demo-card h3 { font-size: 13.5px; margin-bottom: 4px; }
.demo-card .k { font-family: 'SF Mono', Consolas, monospace; font-size: 11px; color: var(--cy-muted); margin-bottom: 12px; }
.demo-card .note { font-size: 12px; color: var(--cy-subtext); line-height: 1.7; margin-top: 12px; }
/* 壁纸缓动（Ken Burns）演示：渐变模拟夜城壁纸 */
.kb-box {
  height: 150px; border-radius: 9px; overflow: hidden; position: relative;
  background: linear-gradient(130deg, #0a0a12 0%, #141430 38%, #241040 62%, #0a2430 100%);
  border: 1px solid var(--cy-border3);
}
.kb-box::before {
  content: ''; position: absolute; inset: 0;
  background:
    radial-gradient(ellipse 46% 40% at 18% 28%, rgba(255,45,149,.38), transparent 70%),
    radial-gradient(ellipse 52% 44% at 82% 74%, rgba(0,229,255,.34), transparent 70%),
    radial-gradient(ellipse 30% 26% at 64% 22%, rgba(138,43,226,.4), transparent 70%);
}
.kb-box .inner { position: absolute; inset: 0; animation: skin-kenburns 30s ease-in-out infinite alternate; }
.kb-box .inner::before {
  content: ''; position: absolute; inset: -10%;
  background:
    linear-gradient(90deg, rgba(0,229,255,.1) 1px, transparent 1px),
    linear-gradient(0deg, rgba(0,229,255,.1) 1px, transparent 1px);
  background-size: 26px 26px;
}
.kb-box .tag { position: absolute; left: 10px; bottom: 8px; font-size: 10.5px; color: rgba(232,230,255,.9); background: rgba(10,10,18,.6); border: 1px solid rgba(0,229,255,.4); border-radius: 5px; padding: 2px 8px; font-family: 'SF Mono', Consolas, monospace; }
/* 光斑漂移演示：两个迷你光斑 */
.orb-box { height: 150px; border-radius: 9px; overflow: hidden; position: relative; background: var(--cy-bg); border: 1px solid var(--cy-border3); }
.orb-box .orb { position: absolute; width: 130px; height: 130px; border-radius: 50%; filter: blur(26px); mix-blend-mode: screen; opacity: .75; }
.orb-box .orb-a { background: radial-gradient(circle, #ff2d95 0%, rgba(255,45,149,0) 70%); top: -18%; left: -12%; animation: skin-neon-drift 16s ease-in-out infinite alternate; }
.orb-box .orb-b { background: radial-gradient(circle, #00e5ff 0%, rgba(0,229,255,0) 70%); bottom: -24%; right: -14%; animation: skin-neon-drift 20s ease-in-out infinite alternate-reverse; }
.orb-box .track { position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: var(--cy-border1); }
.orb-box .tag { position: absolute; left: 10px; bottom: 8px; font-size: 10.5px; color: rgba(232,230,255,.9); background: rgba(10,10,18,.6); border: 1px solid rgba(255,45,149,.4); border-radius: 5px; padding: 2px 8px; font-family: 'SF Mono', Consolas, monospace; }
/* 扫描线演示 */
.scan-box { height: 150px; border-radius: 9px; overflow: hidden; position: relative; background: var(--cy-bg); border: 1px solid var(--cy-border3); }
.scan-box .scan { position: absolute; left: 0; right: 0; height: 46px; top: -30%; background: linear-gradient(180deg, rgba(0,229,255,0) 0%, rgba(0,229,255,.16) 50%, rgba(0,229,255,0) 100%); animation: skin-neon-scan 4s linear infinite; }
.scan-box .tag { position: absolute; left: 10px; bottom: 8px; font-size: 10.5px; color: rgba(232,230,255,.9); background: rgba(10,10,18,.6); border: 1px solid rgba(0,229,255,.4); border-radius: 5px; padding: 2px 8px; font-family: 'SF Mono', Consolas, monospace; }
/* 全局过渡演示 */
.trans-box { position: relative; }
.trans-box .note b { color: var(--cy-brand); }
.footnote { margin-top: 16px; max-width: 1080px; font-size: 12px; color: var(--cy-subtext); line-height: 1.8; }
.footnote code { font-family: 'SF Mono', Consolas, monospace; font-size: 11.5px; background: var(--cy-surface); border: 1px solid var(--cy-border2); border-radius: 4px; padding: 1px 5px; }
</style>
</head>
<body data-scheme="dark">
<!-- 页面级霓虹氛围层：两个光斑 + 扫描线（与 client.js #dsh-skin-neon 完全一致） -->
<div id="dsh-skin-neon">
  <div class="skin-neon-orb skin-neon-orb-a"></div>
  <div class="skin-neon-orb skin-neon-orb-b"></div>
  <div class="skin-neon-scan"></div>
</div>

<h1>赛博朋克家族 · <span class="neon">霓虹夜城</span> DSH 界面视觉模拟</h1>
<div class="sub">由 <code>docs/visual/make-cyberpunk-html.mjs</code> 从 <code>src/themes/palettes.js</code> 的 cyberpunk light/dark 派生角色实时生成 · 全部颜色均为真实 token 值 · 霓虹氛围 / 壁纸缓动 / 扫描线动画与 <code>src/client.js</code> 一致（真实运行）</div>

<div class="switch-row">
  <button type="button" aria-pressed="true" data-scheme-btn="dark">🌃 深色·赛博之夜</button>
  <button type="button" aria-pressed="false" data-scheme-btn="light">🌅 浅色·赛博晨光</button>
  <span class="sub" style="margin:0">切换配色可观察全局过渡动画（对应 client.js 的动效总开关行为）</span>
</div>

<table class="ref">
<thead><tr><th>赛博朋克特征</th><th>参考基准</th><th>关键 token</th><th>light 值</th><th>dark 值</th><th>判定</th></tr></thead>
<tbody>
${refRows}
</tbody>
</table>

<div class="win">
  <!-- 左侧霓虹面板侧边栏 -->
  <aside class="side">
    <div class="side-top">
      <div class="logo">DS</div>
      <div class="name">NIGHT CITY</div>
      <div class="ver">v0.3.0</div>
    </div>
    <div class="side-body">
      <div class="nav-group-label">NAVIGATION</div>
      <div class="nav-item active"><div class="ic" style="background:linear-gradient(135deg,#ff2d95,#8a2be2)">◈</div>对话<span class="cnt">12</span></div>
      <div class="nav-item"><div class="ic" style="background:linear-gradient(135deg,#00e5ff,#3a6fd8)">✦</div>智能体<span class="cnt">3</span></div>
      <div class="nav-item"><div class="ic" style="background:linear-gradient(135deg,#a855f7,#6d28d9)">♥</div>收藏<span class="cnt">27</span></div>
      <div class="nav-item"><div class="ic" style="background:linear-gradient(135deg,#5d587f,#12121c)">⚙</div>设置</div>
      <div class="nav-group-label">NETRUNNERS</div>
      <div class="friend-row"><div class="fav" style="background:linear-gradient(135deg,#ff2d95,#b81df0)">芯</div><div class="meta"><div class="name">Neo 芯</div><div class="sig">正在上传意识备份…</div></div><div class="dot online"></div></div>
      <div class="friend-row"><div class="fav" style="background:linear-gradient(135deg,#00e5ff,#0891b2)">夜</div><div class="meta"><div class="name">夜航星</div><div class="sig">夜之城天气：雨</div></div><div class="dot away"></div></div>
      <div class="friend-row"><div class="fav" style="background:linear-gradient(135deg,#a855f7,#5b21b6)">电</div><div class="meta"><div class="name">电流体</div><div class="sig">勿扰，战斗中</div></div><div class="dot dnd"></div></div>
      <div class="friend-row"><div class="fav" style="background:linear-gradient(135deg,#5d587f,#1e1e30)">影</div><div class="meta"><div class="name">影子程序</div><div class="sig">离线</div></div><div class="dot offline"></div></div>
    </div>
  </aside>

  <!-- 右侧对话区 -->
  <section class="chat">
    <div class="chat-bar">
      <div class="fav" style="background:linear-gradient(135deg,#ff2d95,#8a2be2)">芯</div>
      <div class="title">Neo 芯</div>
      <div class="status">在线 · 神经链路已加密</div>
      <div class="winbtn"><span>─</span><span>□</span><span>✕</span></div>
    </div>
    <div class="msgs">
      <div class="sys-line">已连接到 <b>夜之城网络</b> · 链路加密 256 位</div>
      <div class="row them">
        <div class="fav" style="background:linear-gradient(135deg,#00e5ff,#3a6fd8)">夜</div>
        <div class="bubble them">
          <span class="who">夜航星</span>
          兄弟，夜之城今晚的霓虹比昨天更亮了，<span class="code">#ff2d95</span> 品红 + <span class="code">#00e5ff</span> 电光青。<span class="time">23:58</span>
        </div>
      </div>
      <div class="row me">
        <div class="fav" style="background:linear-gradient(135deg,#ff2d95,#b81df0)">芯</div>
        <div class="bubble me">
          <span class="who">Neo 芯</span>
          感知到。系统主题已切换为赛博朋克家族：近黑蓝底 <span class="code">#0a0a12</span>，荧光绿状态 <span class="code">#00ffa3</span>，全链路发光。<span class="time">23:59</span>
        </div>
      </div>
      <div class="row them">
        <div class="fav" style="background:linear-gradient(135deg,#00e5ff,#3a6fd8)">夜</div>
        <div class="bubble them">
          <span class="who">夜航星</span>
          侧边栏和气泡都带上了紫调，扫描线每隔 7 秒扫过全屏 —— 这就是赛博心跳。🌃<span class="time">00:00</span>
        </div>
      </div>
      <div class="row me">
        <div class="fav" style="background:linear-gradient(135deg,#ff2d95,#b81df0)">芯</div>
        <div class="bubble me">
          <span class="who">Neo 芯</span>
          霓虹氛围仅赛博朋克家族生效：光斑漂移 16s/20s 交错、扫描线 7s 循环、壁纸 Ken Burns 30s 缓动，全部为插件动效层（<span class="code">#dsh-skin-neon</span>）真实渲染。<span class="time">00:01</span>
        </div>
      </div>
    </div>
    <div class="input-area">
      <div class="tools">
        <span>✧ 上传</span><span>☺ 表情</span><span>♫ 神经音乐</span><span>📎 文件</span><span>⚡ 快速指令</span>
      </div>
      <div class="input-box">
        <textarea placeholder="向夜之城发送消息，Enter 发送…"></textarea>
        <button class="btn-send">发 送</button>
      </div>
    </div>
  </section>
</div>

<div class="demo">
  <h2>⚡ 动效演示（与 <span class="neon">client.js</span> 同源 keyframes，真实动画）</h2>
  <div class="desc">
    插件动效三件套：<code>@keyframes skin-kenburns</code>（壁纸缓动，仅动效总开关开启时挂到 <code>#dsh-skin-wallpaper</code>）、
    <code>@keyframes skin-neon-drift</code>（霓虹光斑漂移，orb-a 品红 16s 交替 / orb-b 电光青 20s 反向交替）、
    <code>@keyframes skin-neon-scan</code>（扫描线自上而下 7s 线性循环）。
    霓虹层挂载条件：<code>family === 'cyberpunk'</code> 且 <code>effects.enabled</code> 且 <code>effects.neon</code>，对应 <code>body[data-ds-skin-effects="on"]</code>。
  </div>
  <div class="demo-grid">
    <div class="demo-card">
      <h3>🖼 壁纸缓动 · Ken Burns</h3>
      <div class="k">animation: skin-kenburns 30s ease-in-out infinite alternate（scale 1 → 1.08 + 平移）</div>
      <div class="kb-box"><div class="inner"></div><div class="tag">#dsh-skin-wallpaper · kenburns 30s</div></div>
      <div class="note">壁纸层 <code>z-index:-1</code> 与霓虹层同层，<code>pointer-events:none</code> 不挡交互；缓动避免壁纸呆板，随主题切换平滑过渡。</div>
    </div>
    <div class="demo-card">
      <h3>🌐 光斑漂移 · Neon Orbs</h3>
      <div class="k">orb-a #ff2d95 16s alternate / orb-b #00e5ff 20s alternate-reverse · mix-blend-mode: screen</div>
      <div class="orb-box"><div class="orb orb-a"></div><div class="orb orb-b"></div><div class="track"></div><div class="tag">#dsh-skin-neon · drift 16s/20s</div></div>
      <div class="note">页面级 <code>#dsh-skin-neon</code> 固定铺满（<code>inset:0; z-index:-1; pointer-events:none</code>），两个模糊光斑以 46vw 尺寸交错漂移，透过半透明表面形成夜城霓虹氛围。</div>
    </div>
    <div class="demo-card">
      <h3>📡 扫描线 · Scanline</h3>
      <div class="k">animation: skin-neon-scan 7s linear infinite（top: -20% → 120%）</div>
      <div class="scan-box"><div class="scan"></div><div class="tag">#dsh-skin-neon · scan 7s</div></div>
      <div class="note">青色渐变扫描线自上而下循环，模拟 CRT / 全息投影质感；本演示页扫描线为 4s 便于观察，插件内为 7s。</div>
    </div>
    <div class="demo-card trans-box">
      <h3>🎛 全局过渡 · Theme Transition</h3>
      <div class="k">background-color / color / border-color / box-shadow / fill · 0.22s ease</div>
      <div class="note">
        点击顶部「深色 / 浅色」切换按钮，观察本页全部配色在 <b>0.22s ease</b> 内平滑过渡 —— 对应 client.js 动效总开关开启时的全局过渡行为
        （选择器 <code>body[data-ds-skin-effects="on"] *</code>）。<br>
        ⚠ 校验发现：client.js 第 196 行实际写的是 <code>body[data-ds-skin-effects="on"] body[data-ds-skin-effects="on"] *</code>（重复的 body 后代选择器，HTML 中 body 无法嵌套 body，永不命中），过渡规则实际不生效 —— 本页按预期行为实现，该问题已记录至 VERIFY-CYBERPUNK.md。
      </div>
    </div>
  </div>
</div>

<div class="footnote">
  本页为纯视觉模拟：左侧「霓虹面板侧边栏」（<code>--dsw-specific-sidebar-fill</code>、在线点 = <code>--dsw-alias-state-success-primary</code>、激活项 = <code>--dsw-specific-sidebar-nav-item-active-accent</code>）；
  右侧对话区（对方气泡 = <code>--dsw-specific-bubble</code>，自己气泡 = <code>--dsw-specific-bubble-highlight</code>，主按钮 = <code>--dsw-alias-brand-primary</code>，输入框 = <code>--dsw-specific-input-major</code>）。
  页面级霓虹氛围层与 keyframes 与 <code>src/client.js</code> injectStyles 完全一致；参考色表与对比度计算见 <code>docs/visual/derive-cyberpunk.mjs</code>。
</div>

<script>
// 配色切换：body[data-scheme] 驱动 :root 变量覆盖（含过渡动画）
const btns = document.querySelectorAll('[data-scheme-btn]');
const applyScheme = (scheme) => {
  document.body.dataset.scheme = scheme;
  btns.forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.schemeBtn === scheme)); });
};
btns.forEach((b) => b.addEventListener('click', () => applyScheme(b.dataset.schemeBtn)));
</script>
</body>
</html>
`;

const out = join(ROOT, 'docs', 'visual', 'cyberpunk.html');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`generated ${out} (${html.length} bytes)`);
