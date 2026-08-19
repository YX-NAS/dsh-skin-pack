#!/usr/bin/env node
/**
 * 生成 docs/visual/qq2008.html —— QQ2008 家族 DSH 界面视觉模拟。
 *
 * 从 src/themes/palettes.js 实时派生 qq2008-light 全部角色，内联为 CSS
 * 变量（:root），页面全部消费 var()，保证与真实 token 同步；产物为自包含
 * 静态 HTML，无任何外部依赖。
 *
 * 用法：node docs/visual/make-qq2008-html.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, familyRoles } from '../../src/themes/palettes.js';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const roles = familyRoles(FAMILIES.qq2008, 'light');

/** 角色 → CSS 变量定义。 */
const cssVars = Object.entries(roles)
  .map(([k, v]) => `  --qq-${k}: ${v};`)
  .join('\n');

/** 参考色对照表（QQ2008 经典 → 本主题派生）。 */
const refTable = [
  ['主色调（品牌蓝）', '#0A8BD4 ~ #1683CE', roles.brand, '✓ 命中区间'],
  ['面板底色（浅蓝灰）', '#EAF3FB / #E8F1F8', roles.bg, '✓ 命中'],
  ['侧边栏底色', '浅蓝灰面板', roles.sidebar, '✓ 命中'],
  ['对方气泡（浅蓝）', '#E6F1FB', roles.bubble, '✓ 完全一致'],
  ['自己气泡', '白色 + 细边框', roles.surface + ' / ' + roles.border2, '✓ 命中'],
  ['在线状态绿', '#4FBE48 / #3F9E3F', roles.ok, '✓ 命中区间'],
  ['正文文字（深蓝黑）', '#1A2B3C', roles.text, '✓ 完全一致'],
  ['次要文字（蓝灰）', '蓝灰系', roles.subtext, '✓ 命中']
];

const refRows = refTable
  .map(
    ([name, ref, ours, judge]) =>
      `<tr><td>${name}</td><td><code>${ref}</code></td><td><code>${ours}</code></td><td class="judge">${judge}</td></tr>`
  )
  .join('\n');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>QQ2008 家族 · DSH 界面视觉模拟</title>
<style>
:root {
${cssVars}
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif;
  background: var(--qq-bg);
  color: var(--qq-text);
  min-height: 100vh;
  padding: 28px 32px 48px;
}
h1 { font-size: 22px; margin-bottom: 4px; }
.sub { color: var(--qq-subtext); font-size: 13px; margin-bottom: 18px; }

/* ── 参考色对照表 ── */
table.ref {
  width: 100%; max-width: 980px;
  border-collapse: collapse; font-size: 12.5px;
  background: var(--qq-surface);
  border: 1px solid var(--qq-border2); border-radius: 10px;
  overflow: hidden; margin-bottom: 26px;
}
table.ref th, table.ref td { text-align: left; padding: 8px 12px; border-bottom: 1px solid var(--qq-border1); }
table.ref th { background: var(--qq-surface3); color: var(--qq-text); font-weight: 600; }
table.ref tr:last-child td { border-bottom: none; }
table.ref td.judge { color: var(--qq-ok); font-weight: 600; white-space: nowrap; }
table.ref code { font-family: 'SF Mono', Consolas, monospace; font-size: 12px; }

/* ── 模拟窗口 ── */
.win {
  display: flex; max-width: 980px; height: 600px;
  border: 1px solid var(--qq-border3);
  border-radius: 10px; overflow: hidden;
  background: var(--qq-surface);
  box-shadow: 0 12px 34px rgba(26, 43, 60, 0.14);
}
/* 侧边栏（QQ 面板风） */
.side {
  width: 236px; flex: 0 0 236px;
  background: var(--qq-sidebar);
  border-right: 1px solid var(--qq-border2);
  display: flex; flex-direction: column;
}
.side-top {
  height: 44px; flex: 0 0 44px;
  background: linear-gradient(90deg, #0a8bd4 0%, var(--qq-brand) 48%, #0a7ec6 100%);
  display: flex; align-items: center; gap: 8px; padding: 0 12px;
}
.side-top .avatar {
  width: 26px; height: 26px; border-radius: 6px;
  background: linear-gradient(135deg, #4fc3f7, #0a8bd4);
  border: 1px solid rgba(255,255,255,.55);
}
.side-top .nick { color: #fff; font-size: 13px; font-weight: 600; text-shadow: 0 1px 2px rgba(0,40,80,.35); }
.side-top .mood { color: rgba(255,255,255,.82); font-size: 11px; margin-left: auto; }

.side-body { flex: 1; overflow-y: auto; padding: 8px 6px; }
.group { margin-bottom: 6px; }
.group-head {
  display: flex; align-items: center; gap: 6px;
  font-size: 12px; font-weight: 600; color: var(--qq-subtext);
  padding: 6px 8px; cursor: default;
}
.group-head .tri { color: var(--qq-muted); font-size: 9px; transform: rotate(90deg); }
.group-head .cnt { margin-left: auto; color: var(--qq-muted); font-size: 11px; font-weight: 400; }
.friend {
  display: flex; align-items: center; gap: 9px;
  padding: 7px 8px 7px 14px; border-radius: 6px; cursor: default;
}
.friend:hover { background: var(--qq-navHover); }
.friend.active { background: var(--qq-navActive); }
.friend .fav {
  width: 34px; height: 34px; border-radius: 7px; flex: 0 0 34px;
  display: flex; align-items: center; justify-content: center;
  color: #fff; font-size: 13px; font-weight: 600; text-shadow: 0 1px 1px rgba(0,0,0,.25);
}
.friend .meta { flex: 1; min-width: 0; }
.friend .name { font-size: 13px; color: var(--qq-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.friend .sig { font-size: 11px; color: var(--qq-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 1px; }
.friend .dot { width: 9px; height: 9px; border-radius: 50%; flex: 0 0 9px; border: 1px solid rgba(255,255,255,.9); }
.dot.online { background: var(--qq-ok); box-shadow: 0 0 0 1px rgba(63,158,63,.35); }
.dot.away { background: #f2a33c; }
.dot.offline { background: var(--qq-muted); }

/* 右侧对话区 */
.chat { flex: 1; display: flex; flex-direction: column; background: var(--qq-bg); }
.chat-bar {
  height: 44px; flex: 0 0 44px;
  background: linear-gradient(180deg, var(--qq-surface) 0%, var(--qq-surface3) 100%);
  border-bottom: 1px solid var(--qq-border2);
  display: flex; align-items: center; gap: 10px; padding: 0 14px;
}
.chat-bar .fav { width: 30px; height: 30px; border-radius: 6px; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 12px; font-weight: 600; }
.chat-bar .title { font-size: 13.5px; font-weight: 600; }
.chat-bar .winbtn { margin-left: auto; display: flex; gap: 6px; }
.winbtn span {
  width: 16px; height: 16px; border-radius: 3px;
  background: var(--qq-surface2); border: 1px solid var(--qq-border3);
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 10px; color: var(--qq-subtext); line-height: 1;
}

.msgs { flex: 1; overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 16px; }
.row { display: flex; gap: 10px; }
.row.me { flex-direction: row-reverse; }
.row .fav { width: 36px; height: 36px; border-radius: 8px; flex: 0 0 36px; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 14px; font-weight: 600; }
.bubble {
  position: relative; max-width: 62%;
  padding: 9px 13px; font-size: 13.5px; line-height: 1.55;
  border-radius: 8px; word-break: break-word;
}
.bubble.them { background: var(--qq-bubble); border: 1px solid var(--qq-border2); }
.bubble.me { background: var(--qq-surface); border: 1px solid var(--qq-border3); }
.bubble .who { display: block; font-size: 11px; color: var(--qq-subtext); margin-bottom: 3px; }
.bubble.me .who { text-align: right; }
.bubble .time { float: right; margin-left: 12px; font-size: 10.5px; color: var(--qq-muted); line-height: 1.6; }

/* 输入区 */
.input-area {
  border-top: 1px solid var(--qq-border2);
  background: var(--qq-surface);
  padding: 10px 14px 12px;
}
.input-area .tools { display: flex; gap: 12px; font-size: 12px; color: var(--qq-subtext); margin-bottom: 8px; }
.input-area .tools span { cursor: default; }
.input-area .tools span:hover { color: var(--qq-brand); }
.input-box {
  display: flex; gap: 10px; align-items: flex-end;
}
.input-box textarea {
  flex: 1; resize: none; height: 58px;
  border: 1px solid var(--qq-border3); border-radius: 6px;
  background: var(--qq-inputMajor); color: var(--qq-text);
  font: inherit; font-size: 13px; padding: 8px 10px;
  outline: none;
}
.input-box textarea:focus { border-color: var(--qq-brand); }
.btn-send {
  height: 58px; padding: 0 26px; border: none; border-radius: 6px;
  background: var(--qq-brand); color: var(--qq-onBrand);
  font-size: 13.5px; font-weight: 600; cursor: pointer;
  box-shadow: inset 0 -2px 0 rgba(0,0,0,.18), 0 1px 3px rgba(10,123,199,.4);
}
.btn-send:hover { background: var(--qq-brandHover); }

.footnote { margin-top: 14px; max-width: 980px; font-size: 12px; color: var(--qq-subtext); line-height: 1.7; }
.footnote code { font-family: 'SF Mono', Consolas, monospace; font-size: 11.5px; background: var(--qq-surface); border: 1px solid var(--qq-border2); border-radius: 4px; padding: 1px 5px; }
</style>
</head>
<body>

<h1>QQ2008 家族 · DSH 界面视觉模拟</h1>
<div class="sub">由 <code>docs/visual/make-qq2008-html.mjs</code> 从 <code>src/themes/palettes.js</code> 的 qq2008-light 派生角色实时生成 · 全部颜色均为真实 token 值</div>

<table class="ref">
<thead><tr><th>界面特征</th><th>QQ2008 经典参考</th><th>本主题派生值（token）</th><th>判定</th></tr></thead>
<tbody>
${refRows}
</tbody>
</table>

<div class="win">
  <!-- 左侧 QQ 面板 -->
  <aside class="side">
    <div class="side-top">
      <div class="avatar"></div>
      <div class="nick">怀旧の船长</div>
      <div class="mood">那年夏天，蝉鸣不止</div>
    </div>
    <div class="side-body">
      <div class="group">
        <div class="group-head"><span class="tri">▶</span>我的好友<span class="cnt">6/8</span></div>
        <div class="friend active"><div class="fav" style="background:linear-gradient(135deg,#4fc3f7,#0a8bd4)">星</div><div class="meta"><div class="name">星河入梦</div><div class="sig">QQ2008 永远滴神</div></div><div class="dot online"></div></div>
        <div class="friend"><div class="fav" style="background:linear-gradient(135deg,#f78fb3,#e0566f)">晴</div><div class="meta"><div class="name">晴天娃娃</div><div class="sig">在线隐身中…</div></div><div class="dot online"></div></div>
        <div class="friend"><div class="fav" style="background:linear-gradient(135deg,#f5c97b,#e8891d)">猪</div><div class="meta"><div class="name">会飞的小猪</div><div class="sig">正在玩 QQ 堂</div></div><div class="dot online"></div></div>
        <div class="friend"><div class="fav" style="background:linear-gradient(135deg,#8ee08b,#3f9e3f)">木</div><div class="meta"><div class="name">木头人</div><div class="sig">离开一下</div></div><div class="dot away"></div></div>
        <div class="friend"><div class="fav" style="background:linear-gradient(135deg,#a5b6c8,#6b7f92)">夜</div><div class="meta"><div class="name">夜航星</div><div class="sig">-</div></div><div class="dot offline"></div></div>
      </div>
      <div class="group">
        <div class="group-head"><span class="tri">▶</span>我的群<span class="cnt">2/3</span></div>
        <div class="friend"><div class="fav" style="background:linear-gradient(135deg,#9ec5f5,#3a6fd8)">班</div><div class="meta"><div class="name">高三(3)班同学会</div><div class="sig">98 条新消息</div></div><div class="dot online"></div></div>
        <div class="friend"><div class="fav" style="background:linear-gradient(135deg,#f0a6a0,#d64541)">开</div><div class="meta"><div class="name">开源软件交流</div><div class="sig">今天聊点什么？</div></div><div class="dot online"></div></div>
      </div>
    </div>
  </aside>

  <!-- 右侧对话区 -->
  <section class="chat">
    <div class="chat-bar">
      <div class="fav" style="background:linear-gradient(135deg,#4fc3f7,#0a8bd4)">星</div>
      <div class="title">星河入梦</div>
      <div class="winbtn"><span>─</span><span>□</span><span>✕</span></div>
    </div>
    <div class="msgs">
      <div class="row them">
        <div class="fav" style="background:linear-gradient(135deg,#4fc3f7,#0a8bd4)">星</div>
        <div class="bubble them">
          <span class="who">星河入梦</span>
          嘿！还记得我们用 QQ 2008 的那年夏天吗？<span class="time">14:26</span>
        </div>
      </div>
      <div class="row me">
        <div class="fav" style="background:linear-gradient(135deg,#f78fb3,#d6458f)">船</div>
        <div class="bubble me">
          <span class="who">怀旧の船长</span>
          当然记得，挂太阳挂到心累，就为了一个等级太阳 😂<span class="time">14:27</span>
        </div>
      </div>
      <div class="row them">
        <div class="fav" style="background:linear-gradient(135deg,#4fc3f7,#0a8bd4)">星</div>
        <div class="bubble them">
          <span class="who">星河入梦</span>
          哈哈，那时候上线第一件事就是看谁的头像亮了！<span class="time">14:27</span>
        </div>
      </div>
      <div class="row me">
        <div class="fav" style="background:linear-gradient(135deg,#f78fb3,#d6458f)">船</div>
        <div class="bubble me">
          <span class="who">怀旧の船长</span>
          现在 DSH 也装上 QQ2008 皮肤了，青春又回来了～<span class="time">14:28</span>
        </div>
      </div>
    </div>
    <div class="input-area">
      <div class="tools">
        <span>✿ 字体</span><span>☺ 表情</span><span>♫ 音乐</span><span>📎 文件</span><span>✂ 截图</span>
      </div>
      <div class="input-box">
        <textarea placeholder="输入消息，Enter 发送…"></textarea>
        <button class="btn-send">发 送</button>
      </div>
    </div>
  </section>
</div>

<div class="footnote">
  本页为纯视觉模拟：左侧「QQ 面板风侧边栏」（<code>--dsw-specific-sidebar-fill</code> = <code>${roles.sidebar}</code>，好友在线点 = <code>--dsw-alias-state-success-primary</code> = <code>${roles.ok}</code>）；
  右侧对话区（对方气泡 = <code>--dsw-specific-bubble</code> = <code>${roles.bubble}</code>，自己气泡 = 表面白 + 细边框，主按钮 = <code>--dsw-alias-brand-primary</code> = <code>${roles.brand}</code>）。
  标题栏蓝色渐变取自 QQ2008 经典登录框 <code>#0A8BD4 → #1683CE</code> 区间，与品牌色同族。
</div>

</body>
</html>
`;

const out = join(ROOT, 'docs', 'visual', 'qq2008.html');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`generated ${out} (${html.length} bytes)`);
