/**
 * dsh-skin-pack — 浏览器半。
 *
 * 约束：本文件是客户端 bundle 的唯一入口，构建产物必须是单文件 CJS
 * factory（window.__ModuleLoader__.load）。因此：
 *   - 只能 import 本地模块（scripts/build-client.mjs 会内联）与 seed 模块
 *     （react、@deepseek-ai/dsh-client-runtime/client 等，运行时由
 *     __ModuleLoader__ 的 require 提供 —— 后者经 dsh.client.inject 声明
 *     为图依赖边，先于本 bundle 加载）；
 *   - 不得 import 任何其他 npm 包 —— 外部依赖必须打进 bundle；
 *   - 模块级导出 `inject`（所需服务）与 `apply`（插件主体）。
 *
 * 主题应用单机制：家族/强调色/壁纸全部走 ctx.theme.overrideTokens 覆盖层，
 * 每个 token 带 {light,dark} 双值，按活动配色取用；配色模式
 * （light/dark/system）经 ctx.theme.setTheme 写入 ui-theme preference，
 * 与内置 Appearance 面板保持一致。覆盖层按「签名去重」，输入不变绝不
 * 重建 —— overrideTokens 会同步发 theme/change，不做去重会形成重入风暴。
 *
 * 设置面板 store 采用运行时契约的 DefineStore handle（defineStore），
 * 参照 ui-theme AppearanceRow 的样板：面板挂载时 slots 系统经
 * inject(actions) 把 store 实例的 actions 交给我们（bound），此后所有
 * store 写入都走 bound.*，组件经 useStore 读快照。
 */
import {
  createElement as h
} from 'react';
import { defineStore } from '@deepseek-ai/dsh-client-runtime/client';
import {
  ACCENT_HEX,
  BACKGROUND_KINDS,
  BOOT_GLOBAL,
  FAMILY_IDS,
  LAYER_ACCENT,
  LAYER_FAMILY,
  LAYER_WALLPAPER,
  LOCALE_NS,
  NEON_FAMILY,
  REGION_COLOR_PRESETS,
  ROUTE_PREFIX,
  SETTINGS_SLOT_ORDER,
  WALLPAPER_FITS,
  WALLPAPER_FOGS,
  WALLPAPER_KINDS
} from './shared/constants.js';
import {
  FAMILIES,
  accentOverrideTokens,
  backgroundOverrideTokens,
  familyOverrideTokens
} from './themes/palettes.js';

/** 所需客户端服务（cordis fiber inject）。 */
export const inject = ['slots', 'locale', 'theme'];

/** 客户端侧默认偏好（与 Host settings.js 的 DEFAULT_PREFS 同形；client 不能
 *  import settings.js —— 它依赖 schemastery —— 属必要重复，见 REVIEW §2.4）。 */
const CLIENT_DEFAULT_PREFS = Object.freeze({
  family: 'aurora',
  scheme: 'system',
  accent: '',
  wallpaper: Object.freeze({
    kind: 'none',
    value: '',
    fit: 'cover',
    opacity: 0.35,
    fog: 'auto'
  }),
  chatList: Object.freeze({ kind: 'none', value: '', opacity: 0.35 }),
  chat: Object.freeze({ kind: 'none', value: '', opacity: 0.35 }),
  effects: Object.freeze({ enabled: true, neon: true })
});

/**
 * 引导数据本地净化：__DSH_SKIN_BOOT__ 由 Host normalizePrefs 生成，本应是
 * 合法偏好；但该全局变量可能来自陈旧版本、被手工篡改或其它注入，在进入
 * 覆盖层 / setTheme 之前做一次白名单净化，脏值一律回落默认（与 Host 侧
 * normalizePrefs 同规则，保证客户端本地状态永远是合法形状）。
 */
function normalizeBootPrefs(value) {
  const src = value && typeof value === 'object' ? value : {};
  const w = src.wallpaper && typeof src.wallpaper === 'object' ? src.wallpaper : {};
  const accent = typeof src.accent === 'string' ? src.accent.trim().slice(0, 32) : '';
  const region = (region) => {
    const r = region && typeof region === 'object' ? region : {};
    return {
      kind: BACKGROUND_KINDS.includes(r.kind) ? r.kind : 'none',
      value: typeof r.value === 'string' ? r.value.slice(0, 2048) : '',
      opacity:
        typeof r.opacity === 'number' && Number.isFinite(r.opacity)
          ? Math.min(0.9, Math.max(0, r.opacity))
          : CLIENT_DEFAULT_PREFS.chatList.opacity
    };
  };
  return {
    family: FAMILY_IDS.includes(src.family) ? src.family : CLIENT_DEFAULT_PREFS.family,
    scheme: ['light', 'dark', 'system'].includes(src.scheme) ? src.scheme : CLIENT_DEFAULT_PREFS.scheme,
    accent: ACCENT_HEX.test(accent) ? accent : '',
    wallpaper: {
      kind: WALLPAPER_KINDS.includes(w.kind) ? w.kind : CLIENT_DEFAULT_PREFS.wallpaper.kind,
      // kind:'url' 的 value 只做长度截断（与 Host 一致）：逐字输入的中间态
      // 不清空；真正的 http(s) 白名单在消费侧（syncWallpaper / regionBackground）。
      value: typeof w.value === 'string' ? w.value.slice(0, 2048) : '',
      fit: WALLPAPER_FITS.includes(w.fit) ? w.fit : CLIENT_DEFAULT_PREFS.wallpaper.fit,
      opacity:
        typeof w.opacity === 'number' && Number.isFinite(w.opacity)
          ? Math.min(0.9, Math.max(0, w.opacity))
          : CLIENT_DEFAULT_PREFS.wallpaper.opacity,
      fog: WALLPAPER_FOGS.includes(w.fog) ? w.fog : CLIENT_DEFAULT_PREFS.wallpaper.fog
    },
    chatList: region(src.chatList),
    chat: region(src.chat),
    effects: {
      enabled:
        typeof src.effects?.enabled === 'boolean'
          ? src.effects.enabled
          : CLIENT_DEFAULT_PREFS.effects.enabled,
      neon:
        typeof src.effects?.neon === 'boolean' ? src.effects.neon : CLIENT_DEFAULT_PREFS.effects.neon
    }
  };
}

/* ───────────────────────── HTTP 通道（同源路由） ───────────────────────── */

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  const body = await res.json().catch(() => null);
  if (!res.ok || body === null || body.ok === false) {
    throw new Error(body?.error ?? `HTTP ${res.status}`);
  }
  return body;
}

function getPrefs() {
  return fetchJson(`${ROUTE_PREFIX}/prefs`);
}

function putPrefs(prefs) {
  return fetchJson(`${ROUTE_PREFIX}/prefs`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(prefs)
  });
}

/** 扩展名 → MIME（部分系统对本地文件不填 type，用扩展名兜底）。 */
const MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif'
};

/** 上传本地图片为壁纸。 */
async function uploadWallpaper(file) {
  const ext = file.name?.split('.').pop()?.toLowerCase();
  const type = file.type || (ext !== void 0 && MIME_BY_EXT[ext]) || '';
  if (type === '') throw new Error('unsupported file type');
  const res = await fetch(`${ROUTE_PREFIX}/wallpaper`, {
    method: 'POST',
    headers: { 'content-type': type },
    body: file
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || body === null || body.ok === false) {
    throw new Error(body?.error ?? `HTTP ${res.status}`);
  }
  return body.url;
}

/* ───────────────────────── 壁纸 DOM 层 ───────────────────────── */

const WALLPAPER_ID = 'dsh-skin-wallpaper';

/** 注入本插件样式（data-plugin 标记，遵循 O6 认领约定）。 */
function injectStyles() {
  const css = [
    `#${WALLPAPER_ID}{position:fixed;inset:0;z-index:-1;background-position:center;background-repeat:no-repeat;pointer-events:none;}`,
    `#${WALLPAPER_ID}.${WALLPAPER_ID}-stretch{background-size:100% 100%;}`,
    `#${WALLPAPER_ID}.${WALLPAPER_ID}-contain{background-size:contain;}`,
    `#${WALLPAPER_ID}.${WALLPAPER_ID}-cover{background-size:cover;}`,
    // 壁纸缓动（Ken Burns）：effects.enabled 时缓慢缩放，避免呆板
    `body[data-ds-skin-effects="on"] #${WALLPAPER_ID}{animation:skin-kenburns 30s ease-in-out infinite alternate;}`,
    `@keyframes skin-kenburns{from{transform:scale(1) translate(0,0);}to{transform:scale(1.08) translate(-1.2%,-1.2%);}}`,
    // 霓虹氛围层（cyberpunk 专属）：光斑漂移 + 扫描线。纯插件自有 DOM，
    // z-index:-1 与壁纸同层、透过半透明表面可见；pointer-events:none 不挡交互
    `#dsh-skin-neon{position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden;}`,
    `#dsh-skin-neon .skin-neon-orb{position:absolute;width:46vw;height:46vw;border-radius:50%;filter:blur(70px);opacity:0.5;mix-blend-mode:screen;}`,
    `#dsh-skin-neon .skin-neon-orb-a{background:radial-gradient(circle,#ff2d95 0%,rgba(255,45,149,0) 70%);top:-12%;left:-8%;animation:skin-neon-drift 16s ease-in-out infinite alternate;}`,
    `#dsh-skin-neon .skin-neon-orb-b{background:radial-gradient(circle,#00e5ff 0%,rgba(0,229,255,0) 70%);bottom:-14%;right:-10%;animation:skin-neon-drift 20s ease-in-out infinite alternate-reverse;}`,
    `@keyframes skin-neon-drift{from{transform:translate(0,0) scale(1);}to{transform:translate(6vw,5vh) scale(1.15);}}`,
    `#dsh-skin-neon .skin-neon-scan{position:absolute;left:0;right:0;height:120px;top:-20%;background:linear-gradient(180deg,rgba(0,229,255,0) 0%,rgba(0,229,255,0.07) 50%,rgba(0,229,255,0) 100%);animation:skin-neon-scan 7s linear infinite;}`,
    `@keyframes skin-neon-scan{from{top:-20%;}to{top:120%;}}`,
    // 主题/深浅切换的平滑过渡（限常见属性、短时长；选择器挂在 body 的
    // data 属性上，避免对禁用状态也生效）
    `body[data-ds-skin-effects="on"] *{transition:background-color .22s ease,color .22s ease,border-color .22s ease,box-shadow .22s ease,fill .22s ease;}`,
    `.skin-pack-card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px;}`,
    `.skin-pack-label{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}`,
    `.skin-pack-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}`,
    `.skin-pack-swatch{width:28px;height:28px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);cursor:pointer;box-sizing:border-box;}`,
    `.skin-pack-swatch[aria-pressed=true]{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}`,
    `.skin-pack-pill{padding:4px 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:12px;}`,
    `.skin-pack-pill[aria-pressed=true]{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);border-color:transparent;}`,
    `.skin-pack-input{background:var(--dsw-specific-input-major);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;color:var(--dsw-alias-label-primary);padding:6px 10px;font:inherit;min-width:180px;}`
  ].join('\n');
  const tagId = `${WALLPAPER_ID}-styles`;
  if (document.querySelector(`style[data-plugin-css="${tagId}"]`) !== null) return;
  const tag = document.createElement('style');
  tag.dataset.plugin = 'dsh-skin-pack';
  tag.dataset.pluginCss = tagId;
  tag.textContent = css;
  document.head.appendChild(tag);
}

/** 创建/复用壁纸层 div（body 未就绪时挂一次性 DOMContentLoaded 重试，防御性）。 */
function wallpaperEl() {
  let el = document.getElementById(WALLPAPER_ID);
  if (el === null) {
    el = document.createElement('div');
    el.id = WALLPAPER_ID;
    if (document.body) {
      document.body.appendChild(el);
    } else {
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          document.body?.appendChild(el);
        },
        { once: true }
      );
    }
  }
  return el;
}

/* ───────────────────────── 动效层（霓虹氛围 / 壁纸缓动 / 过渡） ───────────────────────── */

const NEON_ID = 'dsh-skin-neon';

/** 创建/复用霓虹氛围层（两个光斑 + 扫描线，纯插件自有 DOM）。 */
function neonEl() {
  let el = document.getElementById(NEON_ID);
  if (el === null) {
    el = document.createElement('div');
    el.id = NEON_ID;
    const orbA = document.createElement('div');
    orbA.className = 'skin-neon-orb skin-neon-orb-a';
    const orbB = document.createElement('div');
    orbB.className = 'skin-neon-orb skin-neon-orb-b';
    const scan = document.createElement('div');
    scan.className = 'skin-neon-scan';
    el.append(orbA, orbB, scan);
    if (document.body) document.body.appendChild(el);
  }
  return el;
}

/**
 * 同步动效状态到 DOM：
 *   body[data-ds-skin-effects] —— 动效总开关（壁纸缓动 / 全局过渡 CSS 选择器）；
 *   霓虹氛围层 —— 仅 cyberpunk 家族 + effects.enabled + effects.neon 时挂载。
 * 这些 data 属性与氛围层均为插件自有状态，不触碰框架样式。
 */
function syncEffects(prefs) {
  if (!document.body) return;
  const enabled = prefs.effects?.enabled !== false;
  const neonOn = enabled && prefs.effects?.neon !== false && prefs.family === NEON_FAMILY;
  document.body.dataset.dsSkinEffects = enabled ? 'on' : 'off';
  if (neonOn) {
    const el = neonEl();
    el.style.display = 'block';
  } else {
    document.getElementById(NEON_ID)?.remove();
  }
}

/**
 * 把偏好同步到壁纸 DOM 层。
 * kind:'url' 走消费侧 http(s) 白名单 —— 脏值（javascript: 等）永不进 CSS，
 * 但不清空输入框（normalizePrefs 对 value 保持宽松，逐字输入不被打断）。
 */
function syncWallpaper(prefs, wallpaperUrl) {
  const w = prefs.wallpaper;
  let url = null;
  if (w.kind === 'url') {
    url = /^https?:\/\//i.test(w.value) ? w.value : null;
  } else if (w.kind === 'upload') {
    url = wallpaperUrl;
  }
  const el = wallpaperEl();
  el.className = `${WALLPAPER_ID}-${w.fit}`;
  if (url === null) {
    el.style.display = 'none';
    el.style.backgroundImage = '';
    return;
  }
  el.style.display = 'block';
  el.style.backgroundImage = `url("${String(url).replaceAll('"', '\\"')}")`;
}

/* ───────────────────────── 覆盖层管理（签名去重） ───────────────────────── */

/**
 * 把三个覆盖层（家族/强调色/壁纸）同步到 ThemeRuntime。
 * 每个层一个签名：签名不变 → 完全不调用 overrideTokens（避免
 * theme/change 重入风暴）；签名变 → 同 source 重新调用即整体替换该层
 * （运行时契约：同 source 重调替换整层并置顶，旧 disposer 变 no-op，
 * 因此替换时不再先调旧 disposer —— 先删后增会多发一次 theme/change 且
 * 有瞬时空窗；直接重调只有一次 publish）。空层（无强调色 / 无壁纸）→
 * 调用其 disposer 移除。
 */
function applyLayers(theme, prefs, state) {
  // 家族层（始终存在）。签名在调用成功后更新：若 overrideTokens 抛错，
  // 签名保持旧值，下一次同输入仍会重试（而非因签名已更新而静默跳过）。
  if (state.familySig !== prefs.family) {
    const family = FAMILY_IDS.includes(prefs.family) ? prefs.family : 'aurora';
    state.familyDispose = theme.overrideTokens(LAYER_FAMILY, familyOverrideTokens(family));
    state.familySig = family;
  }
  // 强调色层
  const accentSig = ACCENT_HEX.test(prefs.accent) ? prefs.accent : '';
  if (state.accentSig !== accentSig) {
    if (accentSig !== '') {
      state.accentDispose = theme.overrideTokens(LAYER_ACCENT, accentOverrideTokens(accentSig));
    } else {
      state.accentDispose?.();
      state.accentDispose = null;
    }
    state.accentSig = accentSig;
  }
  // 背景层（原壁纸层 + 两个区域背景）：fog:none 需要家族底色（两配色
  // 各取各的）。直接读 FAMILIES —— 家族从不 register，theme.getTheme()
  // .themes 里查不到 `${family}-${scheme}`，读它会静默回落常量色
  // （fog:none 失效）。
  const resolveSchemeColor = (scheme) => {
    const family = FAMILIES[prefs.family];
    const color = family?.[scheme]?.bg;
    return color ?? (scheme === 'dark' ? '#14161b' : '#f7f8fa');
  };
  // upload 文件 id → 托管 URL（regionBackground 消费侧解析）
  const resolveUploadUrl = (id) =>
    typeof id === 'string' && /^[A-Za-z0-9._-]+$/.test(id)
      ? `${ROUTE_PREFIX}/wallpaper/${encodeURIComponent(id)}`
      : null;
  const wp = prefs.wallpaper;
  const wpSig = JSON.stringify([
    wp.kind,
    wp.value,
    wp.fit,
    wp.opacity,
    wp.fog,
    prefs.family,
    prefs.chatList,
    prefs.chat
  ]);
  if (state.wpSig !== wpSig) {
    const layer = backgroundOverrideTokens(prefs, prefs.accent, resolveSchemeColor, resolveUploadUrl);
    if (layer !== null) {
      state.wpDispose = theme.overrideTokens(LAYER_WALLPAPER, layer);
    } else {
      state.wpDispose?.();
      state.wpDispose = null;
    }
    state.wpSig = wpSig;
  }
}

/* ───────────────────────── 设置面板 UI ───────────────────────── */

/** 强调色预设（'' = 家族默认）。 */
const ACCENT_PRESETS = ['', '#4176e6', '#c9771e', '#2e2e33', '#e5484d', '#30a46c', '#8e4ec6', '#e0a04c'];

function renderSwatches(api, t, prefs) {
  return h(
    'div',
    { className: 'skin-pack-row' },
    ACCENT_PRESETS.map((color) =>
      h('button', {
        key: color || 'default',
        type: 'button',
        className: 'skin-pack-swatch',
        'aria-pressed': (prefs.accent || '') === color,
        title: color === '' ? t('accent.default') : color,
        style: {
          background: color === '' ? 'linear-gradient(135deg,#4176e6,#c9771e)' : color
        },
        onClick: () => api.setAccent(color)
      })
    ),
    h('input', {
      type: 'color',
      className: 'skin-pack-swatch',
      'aria-label': t('accent.custom'),
      value: ACCENT_HEX.test(prefs.accent) ? prefs.accent : '#4176e6',
      onChange: (event) => api.setAccent(event.target.value)
    })
  );
}

function renderWallpaper(api, t, prefs) {
  const w = prefs.wallpaper;
  return h('div', { className: 'skin-pack-card' }, [
    h('div', { className: 'skin-pack-label', key: 'l' }, t('wallpaper.title')),
    h(
      'div',
      { className: 'skin-pack-row', key: 'kind' },
      WALLPAPER_KINDS.map((kind) =>
        h(
          'button',
          {
            type: 'button',
            key: kind,
            className: 'skin-pack-pill',
            'aria-pressed': w.kind === kind,
            onClick: () => api.setWallpaper({ kind })
          },
          t(`wallpaper.kind.${kind}`)
        )
      )
    ),
    w.kind === 'url'
      ? h('div', { className: 'skin-pack-row', key: 'url' }, [
          h('input', {
            key: 'i',
            type: 'text',
            className: 'skin-pack-input',
            'aria-label': t('wallpaper.kind.url'),
            placeholder: 'https://…',
            value: w.value,
            onChange: (event) => api.setWallpaper({ value: event.target.value })
          })
        ])
      : null,
    w.kind === 'upload'
      ? h('div', { className: 'skin-pack-row', key: 'up' }, [
          h('input', {
            key: 'i',
            type: 'file',
            accept: 'image/png,image/jpeg,image/webp,image/gif',
            'aria-label': t('wallpaper.kind.upload'),
            onChange: (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              // 上传尝试结束后重置选择器，允许重选同一文件（失败重试 /
              // 换文件都无需先清空）
              api.upload(file).finally(() => {
                event.target.value = '';
              });
            }
          }),
          w.value !== '' ? h('span', { key: 's', className: 'skin-pack-label' }, w.value) : null
        ])
      : null,
    h(
      'div',
      { className: 'skin-pack-row', key: 'fit' },
      WALLPAPER_FITS.map((fit) =>
        h(
          'button',
          {
            type: 'button',
            key: fit,
            className: 'skin-pack-pill',
            'aria-pressed': w.fit === fit,
            onClick: () => api.setWallpaper({ fit })
          },
          t(`wallpaper.fit.${fit}`)
        )
      )
    ),
    h('div', { className: 'skin-pack-row', key: 'op' }, [
      h('span', { key: 'l', className: 'skin-pack-label' }, t('wallpaper.opacity')),
      h('input', {
        key: 'i',
        type: 'range',
        min: 0,
        max: 0.9,
        step: 0.05,
        'aria-label': t('wallpaper.opacity'),
        value: w.opacity,
        onChange: (event) => api.setWallpaper({ opacity: Number(event.target.value) })
      }),
      h('span', { key: 'v', className: 'skin-pack-label' }, `${Math.round(w.opacity * 100)}%`)
    ]),
    h(
      'div',
      { className: 'skin-pack-row', key: 'fog' },
      WALLPAPER_FOGS.map((fog) =>
        h(
          'button',
          {
            type: 'button',
            key: fog,
            className: 'skin-pack-pill',
            'aria-pressed': w.fog === fog,
            onClick: () => api.setWallpaper({ fog })
          },
          t(`wallpaper.fog.${fog}`)
        )
      )
    )
  ]);
}

/**
 * 区域背景控件（对话列表 / 对话页面共用）：kind（无/颜色/图片链接/
 * 本地上传）+ 纯色取色板 + URL 输入 + 文件上传 + 图片遮罩滑杆。
 * @param {object} api - 动作集（setRegion / upload）。
 * @param {Function} t - locale 翻译。
 * @param {object} prefs - 当前偏好。
 * @param {'chatList'|'chat'} key - 目标区域。
 * @param {string} titleKey - 区域标题 i18n 键。
 */
function renderRegion(api, t, prefs, key, titleKey) {
  const region = prefs[key] ?? { kind: 'none', value: '', opacity: 0.35 };
  const isImage = region.kind === 'url' || region.kind === 'upload';
  return h('div', { className: 'skin-pack-card' }, [
    h('div', { className: 'skin-pack-label', key: 'l' }, t(titleKey)),
    h(
      'div',
      { className: 'skin-pack-row', key: 'kind' },
      BACKGROUND_KINDS.map((kind) =>
        h(
          'button',
          {
            type: 'button',
            key: kind,
            className: 'skin-pack-pill',
            'aria-pressed': region.kind === kind,
            onClick: () => api.setRegion(key, { kind })
          },
          t(`region.kind.${kind}`)
        )
      )
    ),
    region.kind === 'color'
      ? h('div', { className: 'skin-pack-row', key: 'colors' }, [
          ...REGION_COLOR_PRESETS.map((color) =>
            h('button', {
              type: 'button',
              key: color,
              className: 'skin-pack-swatch',
              'aria-pressed': region.value === color,
              title: color,
              style: { background: color },
              onClick: () => api.setRegion(key, { value: color })
            })
          ),
          h('input', {
            type: 'color',
            className: 'skin-pack-swatch',
            'aria-label': t('region.custom'),
            value: /^#[0-9a-f]{6}$/i.test(region.value) ? region.value : '#f2f3f5',
            onChange: (event) => api.setRegion(key, { value: event.target.value })
          })
        ])
      : null,
    region.kind === 'url'
      ? h('div', { className: 'skin-pack-row', key: 'url' }, [
          h('input', {
            key: 'i',
            type: 'text',
            className: 'skin-pack-input',
            'aria-label': t('region.kind.url'),
            placeholder: 'https://…',
            value: region.value,
            onChange: (event) => api.setRegion(key, { value: event.target.value })
          })
        ])
      : null,
    region.kind === 'upload'
      ? h('div', { className: 'skin-pack-row', key: 'up' }, [
          h('input', {
            key: 'i',
            type: 'file',
            accept: 'image/png,image/jpeg,image/webp,image/gif',
            'aria-label': t('region.kind.upload'),
            onChange: (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              api.upload(file, key).finally(() => {
                event.target.value = '';
              });
            }
          }),
          region.value !== '' ? h('span', { key: 's', className: 'skin-pack-label' }, region.value) : null
        ])
      : null,
    isImage
      ? h('div', { className: 'skin-pack-row', key: 'op' }, [
          h('span', { key: 'l', className: 'skin-pack-label' }, t('region.mask')),
          h('input', {
            key: 'i',
            type: 'range',
            min: 0,
            max: 0.9,
            step: 0.05,
            'aria-label': t('region.mask'),
            value: region.opacity,
            onChange: (event) => api.setRegion(key, { opacity: Number(event.target.value) })
          }),
          h('span', { key: 'v', className: 'skin-pack-label' }, `${Math.round(region.opacity * 100)}%`)
        ])
      : null
  ]);
}

/** 动效设置卡片：总开关 + 霓虹氛围（仅 cyberpunk 生效）。 */
function renderEffects(api, t, prefs) {
  const effects = prefs.effects ?? { enabled: true, neon: true };
  const pill = (label, pressed, onClick, hint) =>
    h(
      'button',
      {
        type: 'button',
        className: 'skin-pack-pill',
        'aria-pressed': pressed,
        title: hint,
        onClick
      },
      label
    );
  return h('div', { className: 'skin-pack-card' }, [
    h('div', { className: 'skin-pack-label', key: 'l' }, t('effects.title')),
    h('div', { className: 'skin-pack-row', key: 'enabled' }, [
      pill(t('effects.enabled'), effects.enabled !== false, () => api.setEffects({ enabled: !(effects.enabled !== false) })),
      pill(t('effects.neon'), effects.neon !== false, () => api.setEffects({ neon: !(effects.neon !== false) }), t('effects.neon.hint'))
    ]),
    h('div', { className: 'skin-pack-label', key: 'hint' }, t('effects.neon.hint'))
  ]);
}

function SkinSection({ t, useStore, api }) {
  const prefs = useStore((s) => s.prefs);
  const wallpaperUrl = useStore((s) => s.wallpaperUrl);
  const error = useStore((s) => s.error);
  return h('div', { className: 'skin-pack-card' }, [
    h('div', { className: 'skin-pack-label', key: 't' }, t('title')),
    h(
      'div',
      { className: 'skin-pack-row', key: 'family' },
      FAMILY_IDS.map((id) => {
        const family = FAMILIES[id];
        const brand = family.light.brand;
        return h(
          'button',
          {
            type: 'button',
            key: id,
            className: 'skin-pack-pill',
            'aria-pressed': prefs.family === id,
            title: t(`family.desc.${id}`),
            onClick: () => api.setFamily(id)
          },
          [
            h('span', {
              key: 'sw',
              className: 'skin-pack-swatch',
              style: { background: brand, display: 'inline-block', width: 12, height: 12, verticalAlign: 'middle', marginRight: 6 }
            }),
            t(`family.${id}`)
          ]
        );
      })
    ),
    h(
      'div',
      { className: 'skin-pack-row', key: 'scheme' },
      ['light', 'dark', 'system'].map((scheme) =>
        h(
          'button',
          {
            type: 'button',
            key: scheme,
            className: 'skin-pack-pill',
            'aria-pressed': prefs.scheme === scheme,
            onClick: () => api.setScheme(scheme)
          },
          t(`scheme.${scheme}`)
        )
      )
    ),
    h('div', { className: 'skin-pack-label', key: 'al' }, t('accent.title')),
    renderSwatches(api, t, prefs),
    renderWallpaper(api, t, prefs),
    renderRegion(api, t, prefs, 'chatList', 'region.chatList.title'),
    renderRegion(api, t, prefs, 'chat', 'region.chat.title'),
    renderEffects(api, t, prefs),
    wallpaperUrl !== null && prefs.wallpaper.kind !== 'none'
      ? h('div', { className: 'skin-pack-label', key: 'prev' }, t('wallpaper.preview'))
      : null,
    error !== null ? h('div', { className: 'skin-pack-label', key: 'err', style: { color: 'var(--dsw-alias-state-error-primary)' } }, t(error)) : null
  ]);
}

/* ───────────────────────── 本地化 ───────────────────────── */

const zh = {
  'title': '皮肤',
  'family.aurora': '极光',
  'family.amber': '琥珀',
  'family.mono': '墨玉',
  'family.desc.aurora': 'DeepSeek 蓝基因，通透现代',
  'family.desc.amber': '暖咖啡色系，治愈复古',
  'family.desc.mono': '极简黑白灰，高对比专注',
  'family.qq2008': 'QQ 2008',
  'family.desc.qq2008': '经典 QQ 2008 蓝白回忆杀',
  'family.cyberpunk': '赛博朋克',
  'family.desc.cyberpunk': '霓虹夜城，赛博心跳',
  'scheme.light': '浅色',
  'scheme.dark': '深色',
  'scheme.system': '跟随系统',
  'accent.title': '强调色',
  'accent.default': '家族默认',
  'accent.custom': '自定义强调色',
  'wallpaper.title': '壁纸',
  'wallpaper.kind.none': '无',
  'wallpaper.kind.url': '图片链接',
  'wallpaper.kind.upload': '本地上传',
  'wallpaper.fit.cover': '铺满',
  'wallpaper.fit.contain': '适应',
  'wallpaper.fit.stretch': '拉伸',
  'wallpaper.opacity': '透出强度',
  'wallpaper.fog.auto': '雾：自动',
  'wallpaper.fog.light': '雾：浅色',
  'wallpaper.fog.dark': '雾：深色',
  'wallpaper.fog.none': '雾：无',
  'wallpaper.preview': '壁纸已应用',
  'region.chatList.title': '对话列表背景',
  'region.chat.title': '对话页面背景',
  'region.kind.none': '无',
  'region.kind.color': '颜色',
  'region.kind.url': '图片链接',
  'region.kind.upload': '本地上传',
  'region.mask': '遮罩强度',
  'region.custom': '自定义颜色',
  'effects.title': '动效',
  'effects.enabled': '动效开关（壁纸缓动 + 切换过渡）',
  'effects.neon': '霓虹氛围（光斑 + 扫描线）',
  'effects.neon.hint': '仅赛博朋克家族生效',
  'error.persist': '保存失败，已回滚',
  'error.upload': '上传失败'
};

const en = {
  'title': 'Skin',
  'family.aurora': 'Aurora',
  'family.amber': 'Amber',
  'family.mono': 'Mono',
  'family.desc.aurora': 'DeepSeek-blue DNA, airy and modern',
  'family.desc.amber': 'Warm coffee tones, cozy vintage',
  'family.desc.mono': 'Minimal monochrome, high-contrast focus',
  'family.qq2008': 'QQ 2008',
  'family.desc.qq2008': 'Classic QQ 2008 blue-and-white nostalgia',
  'family.cyberpunk': 'Cyberpunk',
  'family.desc.cyberpunk': 'Neon night city, cyber heartbeat',
  'scheme.light': 'Light',
  'scheme.dark': 'Dark',
  'scheme.system': 'System',
  'accent.title': 'Accent color',
  'accent.default': 'Family default',
  'accent.custom': 'Custom accent color',
  'wallpaper.title': 'Wallpaper',
  'wallpaper.kind.none': 'None',
  'wallpaper.kind.url': 'Image URL',
  'wallpaper.kind.upload': 'Upload',
  'wallpaper.fit.cover': 'Cover',
  'wallpaper.fit.contain': 'Contain',
  'wallpaper.fit.stretch': 'Stretch',
  'wallpaper.opacity': 'Surface opacity',
  'wallpaper.fog.auto': 'Fog: auto',
  'wallpaper.fog.light': 'Fog: light',
  'wallpaper.fog.dark': 'Fog: dark',
  'wallpaper.fog.none': 'Fog: none',
  'wallpaper.preview': 'Wallpaper applied',
  'region.chatList.title': 'Chat list background',
  'region.chat.title': 'Chat area background',
  'region.kind.none': 'None',
  'region.kind.color': 'Color',
  'region.kind.url': 'Image URL',
  'region.kind.upload': 'Upload',
  'region.mask': 'Mask intensity',
  'region.custom': 'Custom color',
  'effects.title': 'Effects',
  'effects.enabled': 'Effects (wallpaper drift + theme transition)',
  'effects.neon': 'Neon ambience (orbs + scanline)',
  'effects.neon.hint': 'Cyberpunk family only',
  'error.persist': 'Save failed, reverted',
  'error.upload': 'Upload failed'
};

/* ───────────────────────── 插件主体 ───────────────────────── */

export function apply(ctx) {
  if (typeof document === 'undefined') return;
  injectStyles();

  // 初始状态：优先用 Host 内联的引导数据（无闪白），随后与 HTTP 校准。
  // 引导数据经 normalizeBootPrefs 本地净化（脏值回落默认），再进覆盖层。
  const boot = (typeof window !== 'undefined' && window[BOOT_GLOBAL]) || {};
  const bootPrefs = boot.prefs || null;

  // 权威态（浏览器侧唯一事实来源）。store 只是设置面板的镜像：面板未
  // 挂载时（bound 为空）store 不参与逻辑，挂载瞬间由 inject 推送当前态。
  let prefs = bootPrefs === null ? CLIENT_DEFAULT_PREFS : normalizeBootPrefs(bootPrefs);
  let wallpaperUrl = boot.wallpaperUrl ?? null;
  let bound = null;      // store 实例的 actions（面板挂载后可用）
  let commitSeq = 0;     // 单调递增：乱序回包/回滚只认最新一次提交
  let prevPrefs = null;  // 回滚的本地快照（GET 也不可用时的最后兜底）
  let prevWallpaperUrl = null;

  // DefineStore handle（运行时契约：resolveStore 要求 handle.create()）。
  const store = defineStore({
    init: () => ({ prefs, wallpaperUrl, loaded: bootPrefs !== null, error: null }),
    actions: {
      apply(d, nextPrefs, nextWallpaperUrl) {
        d.prefs = nextPrefs;
        if (nextWallpaperUrl !== void 0) d.wallpaperUrl = nextWallpaperUrl;
      },
      setError(d, key) {
        d.error = key;
      },
      clearError(d) {
        d.error = null;
      },
      setLoaded(d) {
        d.loaded = true;
      }
    }
  });
  const state = {
    familySig: null,
    accentSig: null,
    wpSig: null,
    familyDispose: null,
    accentDispose: null,
    wpDispose: null
  };

  const applyAll = (nextPrefs) => {
    applyLayers(ctx.theme, nextPrefs, state);
    syncWallpaper(nextPrefs, wallpaperUrl);
    syncEffects(nextPrefs);
  };
  const push = () => bound?.apply(prefs, wallpaperUrl);

  /**
   * 失败回滚（P1-1）：以服务端真值为准（GET /prefs → 恢复 prefs/scheme/
   * 壁纸 DOM），GET 也不可用时回退提交前的本地快照。seq 守卫保证回滚
   * 期间若发生了更新的提交，本次回滚放弃。
   */
  async function rollback(seq) {
    let server;
    try {
      server = await getPrefs();
    } catch (error) {
      // 路由不可用：回退提交前本地快照（prevPrefs/prevWallpaperUrl）
      console.warn('[skin-pack] rollback: GET /prefs failed, using local snapshot', error);
      server = { prefs: prevPrefs, wallpaperUrl: prevWallpaperUrl };
    }
    if (seq !== commitSeq) return;
    prefs = server.prefs;
    wallpaperUrl = server.wallpaperUrl;
    applyAll(prefs);
    ctx.theme.setTheme(prefs.scheme);
    push();
    bound?.setError('error.persist');
  }

  /** 持久化：PUT → 成功以规范化回包对齐；失败走 rollback。 */
  function persist(nextPrefs) {
    const seq = ++commitSeq;
    putPrefs(nextPrefs)
      .then((body) => {
        if (seq !== commitSeq) return; // 已被更新的提交取代（乱序回包守卫）
        prefs = body.prefs;
        wallpaperUrl = body.wallpaperUrl;
        applyAll(prefs);
        push();
      })
      .catch((error) => {
        if (seq !== commitSeq) return;
        console.warn('[skin-pack] persist failed, rolling back', error);
        rollback(seq);
      });
  }

  /**
   * 乐观提交：先本地生效（覆盖层+壁纸 DOM+store 镜像），再持久化。
   * @param {object} nextPrefs - 新偏好。
   * @param {{prefs?: object, wallpaperUrl?: string|null}} [snap] - 可选快照
   *   覆盖（upload 场景：wallpaperUrl 在 commit 前已被乐观更新，须把旧值
   *   显式传给回滚兜底，否则回滚会混入新 URL）。
   */
  function commit(nextPrefs, snap) {
    prevPrefs = snap?.prefs ?? prefs;
    prevWallpaperUrl = snap?.wallpaperUrl ?? wallpaperUrl;
    prefs = nextPrefs;
    push();
    bound?.clearError();
    applyAll(nextPrefs);
    persist(nextPrefs);
  }

  const api = {
    setFamily(family) {
      commit({ ...prefs, family });
    },
    setScheme(scheme) {
      // 先提交（prefs.scheme 已更新 → 随后的 theme/change 监听器看到
      // 相等 → 零操作），再 setTheme 写 ui-theme preference —— 防环依赖
      // 这个顺序。
      commit({ ...prefs, scheme });
      ctx.theme.setTheme(scheme);
    },
    setAccent(accent) {
      commit({ ...prefs, accent });
    },
    setWallpaper(patch) {
      commit({ ...prefs, wallpaper: { ...prefs.wallpaper, ...patch } });
    },
    /** 区域背景（对话列表 / 对话页面）更新。 */
    setRegion(key, patch) {
      commit({ ...prefs, [key]: { ...prefs[key], ...patch } });
    },
    /** 动效配置更新（总开关 / 霓虹氛围）。 */
    setEffects(patch) {
      commit({ ...prefs, effects: { ...prefs.effects, ...patch } });
    },
    /**
     * 上传本地图片：target 决定落地到全局壁纸（wallpaper）还是某个区域
     * （chatList / chat）。上传成功先乐观更新 URL，再 commit 持久化；
     * 显式快照保证上传后 PUT 失败时回滚恢复「上传前」状态。
     */
    async upload(file, target = 'wallpaper') {
      try {
        const url = await uploadWallpaper(file);
        const id = url.split('/').pop();
        if (target === 'wallpaper') {
          const snap = { prefs, wallpaperUrl };
          wallpaperUrl = url;
          commit({ ...prefs, wallpaper: { ...prefs.wallpaper, kind: 'upload', value: id } }, snap);
        } else if (target === 'chatList' || target === 'chat') {
          const snap = { prefs, wallpaperUrl };
          commit({ ...prefs, [target]: { ...prefs[target], kind: 'upload', value: id } }, snap);
        }
      } catch (error) {
        console.warn('[skin-pack] upload failed', error);
        bound?.setError('error.upload');
      }
    }
  };

  // 引导：注册主题时直接应用覆盖层；按持久化偏好设置配色。
  applyAll(prefs);
  ctx.theme.setTheme(prefs.scheme);

  // scheme 分叉闭环（P0-2）：内置外观面板（或任何 setTheme）改变
  // ui-theme preference → theme/change → 与 prefs.scheme 分叉时收敛并
  // 持久化一次。防环论证：
  //   - setScheme 先更新 prefs.scheme 再 setTheme → 监听器看到相等 → 零操作；
  //   - overrideTokens 触发的 theme/change 里 preference 不变 → 零操作；
  //   - OS 配色翻转（system）preference 仍为 'system' → 零操作；
  //   - 只认内置三值，第三方注册主题 id 不落库（schema 也只允许这三值）。
  ctx.on('theme/change', (snap) => {
    const preference = snap?.preference;
    if (typeof preference !== 'string') return;
    if (preference !== 'light' && preference !== 'dark' && preference !== 'system') return;
    if (preference === prefs.scheme) return;
    commit({ ...prefs, scheme: preference });
  });

  // 异步校准持久化偏好（引导数据可能过期）。只在用户尚未提交任何修改时
  // 生效 —— 否则校准回包会覆盖用户刚做的乐观修改（竞态守卫）。
  const bootSeq = commitSeq;
  getPrefs()
    .then((body) => {
      if (commitSeq !== bootSeq) return;
      prefs = body.prefs;
      wallpaperUrl = body.wallpaperUrl;
      applyAll(prefs);
      ctx.theme.setTheme(prefs.scheme);
      push();
      bound?.setLoaded();
    })
    .catch(() => {
      /* 引导数据缺失且路由不可用：保持默认，仅缺壁纸 */
    });

  // 清理：移除全部覆盖层、壁纸/霓虹 DOM、data 属性与样式标签（HMR 重挂载前无残留）。
  ctx.effect(() => () => {
    state.familyDispose?.();
    state.accentDispose?.();
    state.wpDispose?.();
    document.getElementById(WALLPAPER_ID)?.remove();
    document.getElementById(NEON_ID)?.remove();
    delete document.body?.dataset.dsSkinEffects;
    document.querySelector(`style[data-plugin-css="${WALLPAPER_ID}-styles"]`)?.remove();
  }, 'skin-pack: cleanup');

  // 设置面板与本地化。
  ctx.effect(() => ctx.locale.register(LOCALE_NS, { zh, en }), 'skin-pack: settings dictionaries');

  ctx.slots.inject('settings.general.item', () =>
    ctx.slots.register(
      {
        name: 'settings.general.item',
        id: 'skin-pack',
        order: SETTINGS_SLOT_ORDER,
        store,
        locale: LOCALE_NS,
        // 绑定即推送当前态（参照 ui-theme AppearanceRow 的 injected 模式）：
        // slots 系统在渲染时把 store 实例的 actions 交给本函数，此后
        // commit/回滚/校准都经 bound.* 更新 store，组件 useStore 读到最新值。
        inject: (actions) => {
          bound = actions;
          bound.apply(prefs, wallpaperUrl);
          return { api };
        }
      },
      SkinSection
    )
  );
}
