/**
 * dsh-skin-pack — 主题调色板与 token 派生。
 *
 * 设计模型（三层）：
 *   1. 家族原语（primitives）：每个家族 × 每种配色只定义 13 个核心色；
 *   2. 角色派生（roles）：由原语确定性派生出 ~60 个语义角色
 *      （边框=文字低透明度、主按钮=品牌色、hover=文字低透明度……）；
 *   3. token 映射（TOKEN_ROLES）：89 个 --dsw-* 别名/特定 token → 角色。
 *
 * 这样「新增一个家族 = 只写 26 个色值」，其余全部派生，保持全 token 覆盖。
 */
import {
  FAMILY_IDS,
  themeId
} from '../shared/constants.js';
import {
  alpha,
  contrastText,
  cssToRgba,
  darken,
  lighten,
  mix
} from '../shared/color.js';

/** 各配色的边框透明度阶梯。 */
const BORDER_ALPHAS = {
  light: [0.06, 0.1, 0.14, 0.18],
  dark: [0.1, 0.16, 0.2, 0.26]
};

/**
 * 家族定义：每个家族提供 light/dark 两套原语。
 * 字段：bg(应用底色) surface(一级表面) surface2(二级表面) surface3(三级表面)
 * sidebar bubble text subtext muted brand ok warn err。
 */
export const FAMILIES = {
  aurora: {
    label: { zh: '极光', en: 'Aurora' },
    description: { zh: 'DeepSeek 蓝基因，通透现代', en: 'DeepSeek-blue DNA, airy and modern' },
    light: {
      bg: '#f6f7fb', surface: '#ffffff', surface2: '#ffffff', surface3: '#eef0f6',
      sidebar: '#eef0f6', bubble: '#edf1fb',
      text: '#191c24', subtext: '#5b6474', muted: '#98a0b1',
      brand: '#4176e6', ok: '#1f9d61', warn: '#d98324', err: '#c63b32'
    },
    dark: {
      bg: '#0f131c', surface: '#161b27', surface2: '#1b2130', surface3: '#202739',
      sidebar: '#121725', bubble: '#1a2236',
      text: '#e9edf5', subtext: '#9aa4b9', muted: '#5f6a80',
      brand: '#5b8cff', ok: '#39c98a', warn: '#e0a04c', err: '#e2625a'
    }
  },
  amber: {
    label: { zh: '琥珀', en: 'Amber' },
    description: { zh: '暖咖啡色系，治愈复古', en: 'Warm coffee tones, cozy vintage' },
    light: {
      bg: '#faf6ee', surface: '#fffdf8', surface2: '#fffdf8', surface3: '#f4eee1',
      sidebar: '#f2ecdd', bubble: '#fdf5e7',
      text: '#2b241a', subtext: '#6f6553', muted: '#a99d88',
      brand: '#c9771e', ok: '#3f9d63', warn: '#d98e2b', err: '#bf4a3f'
    },
    dark: {
      bg: '#1c1813', surface: '#272119', surface2: '#2d261c', surface3: '#362e21',
      sidebar: '#221d15', bubble: '#342a1b',
      text: '#f2e9dc', subtext: '#b5a78f', muted: '#7d7260',
      brand: '#e8a33d', ok: '#5cb97f', warn: '#e0a04c', err: '#db5a50'
    }
  },
  mono: {
    label: { zh: '墨玉', en: 'Mono' },
    description: { zh: '极简黑白灰，高对比专注', en: 'Minimal monochrome, high-contrast focus' },
    light: {
      bg: '#f7f7f8', surface: '#ffffff', surface2: '#ffffff', surface3: '#ededef',
      sidebar: '#f0f0f1', bubble: '#f2f2f3',
      text: '#18181c', subtext: '#56565e', muted: '#9999a1',
      brand: '#2e2e33', ok: '#1e8a4d', warn: '#b07c16', err: '#c0322b'
    },
    dark: {
      bg: '#0d0d0f', surface: '#16161a', surface2: '#1b1b20', surface3: '#212127',
      sidebar: '#111114', bubble: '#1b1b20',
      text: '#f1f1f3', subtext: '#9c9ca4', muted: '#5e5e66',
      brand: '#cfcfd4', ok: '#33a869', warn: '#c99433', err: '#d84c43'
    }
  },
  qq2008: {
    label: { zh: 'QQ 2008', en: 'QQ 2008' },
    description: {
      zh: '经典 QQ 2008 蓝白回忆杀，青春回来了',
      en: 'Classic QQ 2008 blue-and-white nostalgia'
    },
    light: {
      bg: '#eaf1f8', surface: '#ffffff', surface2: '#f4f8fc', surface3: '#e2ecf6',
      sidebar: '#eaf1f8', bubble: '#e6f1fb',
      text: '#1a2b3c', subtext: '#5a7186', muted: '#93a7bc',
      brand: '#1683ce', ok: '#3f9e3f', warn: '#e88a1d', err: '#d64541'
    },
    dark: {
      bg: '#101a26', surface: '#16222f', surface2: '#1b2a3a', surface3: '#21334a',
      sidebar: '#131e2b', bubble: '#1b2e42',
      text: '#e3edf5', subtext: '#93a7bc', muted: '#5e7390',
      brand: '#2b8fce', ok: '#4fbe48', warn: '#f0a030', err: '#e05a55'
    }
  },
  cyberpunk: {
    label: { zh: '赛博朋克', en: 'Cyberpunk' },
    description: {
      zh: '霓虹夜城，赛博心跳',
      en: 'Neon night city, cyber heartbeat'
    },
    light: {
      bg: '#f2f0fa', surface: '#ffffff', surface2: '#f8f6ff', surface3: '#ece8f8',
      sidebar: '#efecfa', bubble: '#f4edfd',
      text: '#1c1830', subtext: '#5b5580', muted: '#9a93bd',
      brand: '#d61f7f', ok: '#009f6e', warn: '#e08a00', err: '#d6336b'
    },
    dark: {
      bg: '#0a0a12', surface: '#12121c', surface2: '#181826', surface3: '#1e1e30',
      sidebar: '#0d0d18', bubble: '#16162a',
      text: '#e8e6ff', subtext: '#9a94c4', muted: '#5d587f',
      brand: '#ff2d95', ok: '#00ffa3', warn: '#ffb020', err: '#ff3b5c'
    }
  }
};

/**
 * 由家族原语派生该配色下的全部语义角色。
 * @param {object} family - FAMILIES 中某个家族。
 * @param {'light'|'dark'} scheme - 配色模式。
 * @returns {Record<string,string>} 角色 → CSS 颜色值。
 */
export function familyRoles(family, scheme) {
  const p = family[scheme];
  const dark = scheme === 'dark';
  const [ba1, ba2, ba3, ba4] = BORDER_ALPHAS[scheme];
  const text = p.text;
  const surface = p.surface;
  const surface2 = p.surface2;
  const surface3 = p.surface3;

  return {
    // 背景表面
    bg: p.bg,
    surface,
    surface2,
    surface3,
    bgOverlay: mix(surface2, text, dark ? 0.08 : 0.05),
    modulePlatform: mix(surface, text, dark ? 0.06 : 0.03),
    multiSelect: mix(surface, text, dark ? 0.06 : 0.03),
    selector: mix(surface, text, dark ? 0.06 : 0.03),
    tip: mix(surface, text, dark ? 0.06 : 0.03),
    loginInput: mix(surface, text, dark ? 0.05 : 0.02),
    inputMajor: surface,
    skeleton: alpha(text, dark ? 0.1 : 0.05),
    menu: surface3,
    // 遮罩
    mask1: dark ? 'rgba(0, 0, 0, 0.5)' : 'rgba(0, 0, 0, 0.24)',
    mask2: dark ? 'rgba(0, 0, 0, 0.2)' : 'rgba(0, 0, 0, 0.12)',
    mask3: 'rgba(0, 0, 0, 0.48)',
    maskDrop: dark ? alpha(text, 0.7) : 'rgba(255, 255, 255, 0.7)',
    maskPhoto: 'rgba(0, 0, 0, 0.88)',
    // 边框
    border1: alpha(text, ba1),
    border2: alpha(text, ba2),
    border3: alpha(text, ba3),
    border4: alpha(text, ba4),
    borderInverted: dark ? alpha(text, 0.08) : 'rgba(0, 0, 0, 0)',
    borderInverted2: dark ? alpha(text, 0.1) : 'rgba(0, 0, 0, 0)',
    borderThin: alpha(text, dark ? 0.08 : ba2),
    // 文字
    text,
    subtext: p.subtext,
    muted: p.muted,
    caption: mix(p.subtext, p.muted, 0.5),
    dimmed: mix(surface, text, dark ? 0.55 : 0.8),
    textDimmed: mix(surface, text, dark ? 0.35 : 0.92),
    textBrand: dark ? mix(text, p.brand, 0.2) : mix(text, p.brand, 0.45),
    onBrand: contrastText(p.brand),
    invertedText: dark ? mix(text, surface, 0.42) : '#ffffff',
    // 品牌与按钮
    brand: p.brand,
    brandHover: darken(p.brand, dark ? 0.08 : 0.12),
    brandDimmed: alpha(p.brand, dark ? 0.3 : 0.14),
    brandText: contrastText(p.brand),
    contrastFill: dark ? mix(text, surface, 0.16) : mix(text, surface, 0.55),
    elevatedFill: surface,
    floatingFill: surface,
    floatingHover: mix(surface, text, dark ? 0.08 : 0.04),
    ghostActiveFill: mix(surface, text, dark ? 0.1 : 0.07),
    ghostActiveBorder: mix(text, surface, 0.42),
    ghostActiveHover: mix(surface, text, dark ? 0.14 : 0.1),
    infoFill: p.brand,
    infoHover: darken(p.brand, dark ? 0.08 : 0.12),
    toolBarFill: alpha(text, 0.5),
    toolBarFillInvisible: alpha(text, 0.36),
    toolBarHover: alpha(text, 0.6),
    // 交互
    hover: alpha(text, dark ? 0.1 : 0.06),
    hoverActive: alpha(text, dark ? 0.16 : 0.1),
    hoverAccent: alpha(p.brand, dark ? 0.24 : 0.14),
    hoverDanger: alpha(p.err, dark ? 0.16 : 0.06),
    hoverSolid: mix(surface, text, dark ? 0.1 : 0.07),
    // 状态
    ok: p.ok,
    okSecondary: lighten(p.ok, dark ? 0.18 : 0.12),
    okTertiary: alpha(p.ok, dark ? 0.24 : 0.12),
    warn: p.warn,
    warnSecondary: lighten(p.warn, dark ? 0.16 : 0.12),
    warnTertiary: alpha(p.warn, dark ? 0.24 : 0.12),
    warnLabel: darken(p.warn, 0.16),
    err: p.err,
    errSecondary: lighten(p.err, dark ? 0.16 : 0.1),
    biz: p.brand,
    bizTertiary: alpha(p.brand, dark ? 0.24 : 0.12),
    // Markdown
    mdInlineCode: mix(p.bg, text, dark ? 0.12 : 0.05),
    mdCodeBlock: mix(p.bg, text, dark ? 0.08 : 0.03),
    mdCodeBlockBanner: mix(p.bg, text, dark ? 0.1 : 0.05),
    mdCodeSel: surface,
    mdCodeUnsel: mix(p.bg, text, dark ? 0.06 : 0.02),
    mdCitation: mix(p.bg, text, dark ? 0.08 : 0.04),
    mdTag: mix(p.bg, text, dark ? 0.08 : 0.04),
    mdPlaceholder: mix(p.bg, text, dark ? 0.07 : 0.03),
    // 滚动条
    sbBg1: alpha(text, 0.1),
    sbBg2: alpha(text, 0.12),
    sbHover1: alpha(text, 0.18),
    sbHover2: alpha(text, 0.2),
    // 浮层
    tooltip: mix(text, surface, 0.85),
    toast: mix(text, surface, 0.75),
    // 侧边栏 / 会话组件
    sidebar: p.sidebar,
    navActive: mix(p.sidebar, text, dark ? 0.14 : 0.08),
    navActiveAccent: mix(p.sidebar, p.brand, dark ? 0.18 : 0.14),
    navHover: mix(p.sidebar, text, dark ? 0.08 : 0.05),
    bubble: p.bubble,
    bubbleHl: mix(p.bubble, p.brand, dark ? 0.16 : 0.12)
  };
}

/** token → 角色 全映射（89 个 --dsw-alias-* / --dsw-specific-*，保证全覆盖）。 */
export const TOKEN_ROLES = {
  '--dsw-alias-bg-base': 'bg',
  '--dsw-alias-bg-layer-1': 'surface',
  '--dsw-alias-bg-layer-2': 'surface2',
  '--dsw-alias-bg-layer-3': 'surface3',
  '--dsw-alias-bg-mask-1': 'mask1',
  '--dsw-alias-bg-mask-2': 'mask2',
  '--dsw-alias-bg-mask-3': 'mask3',
  '--dsw-alias-bg-mask-drop': 'maskDrop',
  '--dsw-alias-bg-mask-photo': 'maskPhoto',
  '--dsw-alias-bg-module-platform': 'modulePlatform',
  '--dsw-alias-bg-multi-select': 'multiSelect',
  '--dsw-alias-bg-overlay': 'bgOverlay',
  '--dsw-alias-bg-skeleton': 'skeleton',
  '--dsw-alias-border-inverted': 'borderInverted',
  '--dsw-alias-border-inverted2': 'borderInverted2',
  '--dsw-alias-border-l1': 'border1',
  '--dsw-alias-border-l2': 'border2',
  '--dsw-alias-border-l2-darkmode-thin': 'borderThin',
  '--dsw-alias-border-l3': 'border3',
  '--dsw-alias-border-l4': 'border4',
  '--dsw-alias-brand-primary': 'brand',
  '--dsw-alias-brand-primary-invert': 'brand',
  '--dsw-alias-brand-primary-new-colorprimary-new-color': 'brand',
  '--dsw-alias-brand-text': 'brandText',
  '--dsw-alias-button-contrast-fill': 'contrastFill',
  '--dsw-alias-button-elevated-fill': 'elevatedFill',
  '--dsw-alias-button-floating-fill': 'floatingFill',
  '--dsw-alias-button-floating-hover': 'floatingHover',
  '--dsw-alias-button-ghost-active-border': 'ghostActiveBorder',
  '--dsw-alias-button-ghost-active-fill': 'ghostActiveFill',
  '--dsw-alias-button-ghost-active-hover': 'ghostActiveHover',
  '--dsw-alias-button-info-fill': 'infoFill',
  '--dsw-alias-button-info-hover': 'infoHover',
  '--dsw-alias-button-primary-dimmed': 'brandDimmed',
  '--dsw-alias-button-primary-fill': 'brand',
  '--dsw-alias-button-primary-hover': 'brandHover',
  '--dsw-alias-button-tool-bar-fill': 'toolBarFill',
  '--dsw-alias-button-tool-bar-fill-invisible': 'toolBarFillInvisible',
  '--dsw-alias-button-tool-bar-hover': 'toolBarHover',
  '--dsw-alias-interactive-bg-active': 'hoverActive',
  '--dsw-alias-interactive-bg-hover': 'hover',
  '--dsw-alias-interactive-bg-hover-accent': 'hoverAccent',
  '--dsw-alias-interactive-bg-hover-danger': 'hoverDanger',
  '--dsw-alias-interactive-bg-hover-solid': 'hoverSolid',
  '--dsw-alias-label-caption': 'caption',
  '--dsw-alias-label-dimmed': 'dimmed',
  '--dsw-alias-label-primary': 'text',
  '--dsw-alias-label-primary-bluish': 'textBrand',
  '--dsw-alias-label-primary-dimmed': 'textDimmed',
  '--dsw-alias-label-primary-foreground': 'onBrand',
  '--dsw-alias-label-primary-inverted': 'invertedText',
  '--dsw-alias-label-secondary': 'subtext',
  '--dsw-alias-label-tertiary': 'muted',
  '--dsw-alias-markdown-citation': 'mdCitation',
  '--dsw-alias-markdown-code-block': 'mdCodeBlock',
  '--dsw-alias-markdown-code-block-banner': 'mdCodeBlockBanner',
  '--dsw-alias-markdown-code-segment-selected': 'mdCodeSel',
  '--dsw-alias-markdown-code-segment-unselected': 'mdCodeUnsel',
  '--dsw-alias-markdown-inline-code': 'mdInlineCode',
  '--dsw-alias-markdown-placeholder': 'mdPlaceholder',
  '--dsw-alias-markdown-tag': 'mdTag',
  '--dsw-alias-scrollbar-bg-l1': 'sbBg1',
  '--dsw-alias-scrollbar-bg-l2': 'sbBg2',
  '--dsw-alias-scrollbar-hover-l1': 'sbHover1',
  '--dsw-alias-scrollbar-hover-l2': 'sbHover2',
  '--dsw-alias-state-business-primary': 'biz',
  '--dsw-alias-state-business-tertiary': 'bizTertiary',
  '--dsw-alias-state-error-primary': 'err',
  '--dsw-alias-state-error-secondary': 'errSecondary',
  '--dsw-alias-state-success-primary': 'ok',
  '--dsw-alias-state-success-secondary': 'okSecondary',
  '--dsw-alias-state-success-tertiary': 'okTertiary',
  '--dsw-alias-state-warn-label': 'warnLabel',
  '--dsw-alias-state-warn-primary': 'warn',
  '--dsw-alias-state-warn-secondary': 'warnSecondary',
  '--dsw-alias-state-warn-tertiary': 'warnTertiary',
  '--dsw-alias-toast-bg': 'toast',
  '--dsw-alias-tooltip-bg': 'tooltip',
  '--dsw-specific-bubble': 'bubble',
  '--dsw-specific-bubble-highlight': 'bubbleHl',
  '--dsw-specific-input-major': 'inputMajor',
  '--dsw-specific-login-input': 'loginInput',
  '--dsw-specific-menu': 'menu',
  '--dsw-specific-selector': 'selector',
  '--dsw-specific-sidebar-fill': 'sidebar',
  '--dsw-specific-sidebar-nav-item-active': 'navActive',
  '--dsw-specific-sidebar-nav-item-active-accent': 'navActiveAccent',
  '--dsw-specific-sidebar-nav-item-hover': 'navHover',
  '--dsw-specific-tip': 'tip'
};

/**
 * 构建全部主题定义（ThemeDefinition[]，供 ctx.theme.register 逐条注册）。
 * 每个家族注册 light/dark 两个定义 —— ThemeDefinition 单值 token +
 * 单一 colorScheme，家族双模式因此需要两个 id（如 aurora-light）。
 * @returns {Array<{id: string, colorScheme: 'light'|'dark', tokens: Record<string,string>}>}
 */
export function buildThemeDefinitions() {
  const definitions = [];
  for (const familyId of FAMILY_IDS) {
    const family = FAMILIES[familyId];
    for (const scheme of ['light', 'dark']) {
      const roles = familyRoles(family, scheme);
      const tokens = {};
      for (const [token, role] of Object.entries(TOKEN_ROLES)) tokens[token] = roles[role];
      definitions.push({
        id: themeId(familyId, scheme),
        colorScheme: scheme,
        tokens
      });
    }
  }
  return definitions;
}

/**
 * 家族全量覆盖层（overrideTokens 的 {light,dark} 对）。
 *
 * 主题应用的「单机制」选择：家族不通过 ThemeDefinition 注册（那会固定
 * colorScheme、且 'system' 偏好解析到内置主题），而是作为覆盖层打在
 * 活动主题之上 —— 每个 token 带 light/dark 双值，composeActive 按当前
 * 配色取用，因此「家族 + 跟随系统」天然成立；配色模式仍由
 * ctx.theme.setTheme('light'|'dark'|'system') 控制（ui-theme preference
 * 与内置 Appearance 面板保持一致）。
 * @param {string} familyId - FAMILY_IDS 中的家族 id。
 * @returns {Record<string, {light: string, dark: string}>}
 */
export function familyOverrideTokens(familyId) {
  const family = FAMILIES[familyId];
  const light = familyRoles(family, 'light');
  const dark = familyRoles(family, 'dark');
  const out = {};
  for (const [token, role] of Object.entries(TOKEN_ROLES)) {
    out[token] = { light: light[role], dark: dark[role] };
  }
  return out;
}

/**
 * 强调色覆盖层（overrideTokens 的 {light,dark} 对）。
 * 用户自定义强调色 → 品牌系 token；暗色模式对填充类做提亮以保可读。
 * @param {string} accent - 合法 hex 强调色。
 * @returns {Record<string, {light: string, dark: string}>}
 */
export function accentOverrideTokens(accent) {
  const c = accent;
  const darkFill = lighten(c, 0.12);
  return {
    '--dsw-alias-brand-primary': { light: c, dark: c },
    '--dsw-alias-brand-primary-invert': { light: c, dark: c },
    '--dsw-alias-brand-primary-new-colorprimary-new-color': { light: c, dark: c },
    '--dsw-alias-brand-text': { light: contrastText(c), dark: contrastText(darkFill) },
    '--dsw-alias-button-primary-fill': { light: c, dark: c },
    '--dsw-alias-button-primary-hover': { light: darken(c, 0.12), dark: darken(darkFill, 0.08) },
    '--dsw-alias-button-primary-dimmed': { light: alpha(c, 0.16), dark: alpha(c, 0.3) },
    '--dsw-alias-button-info-fill': { light: c, dark: c },
    '--dsw-alias-button-info-hover': { light: darken(c, 0.12), dark: darken(darkFill, 0.08) },
    '--dsw-alias-interactive-bg-hover-accent': { light: alpha(c, 0.14), dark: alpha(c, 0.24) },
    '--dsw-alias-label-primary-bluish': {
      light: mix('#181a20', c, 0.45),
      dark: mix('#eef1f6', c, 0.25)
    },
    '--dsw-alias-label-primary-foreground': { light: contrastText(c), dark: contrastText(darkFill) },
    '--dsw-alias-state-business-primary': { light: c, dark: c },
    '--dsw-alias-state-business-tertiary': { light: alpha(c, 0.14), dark: alpha(c, 0.24) },
    '--dsw-specific-sidebar-nav-item-active-accent': { light: alpha(c, 0.16), dark: alpha(c, 0.22) },
    '--dsw-specific-bubble-highlight': { light: alpha(c, 0.14), dark: alpha(c, 0.2) }
  };
}

/**
 * 区域背景值构造（对话列表 / 对话页面）。
 *
 * CSS 洞察：框架元素的 background 直接消费 token（如
 * `background: var(--dsw-specific-sidebar-fill)`），因此 token 值可以是
 * 任意合法 background 简写 —— 不只是颜色，还可以是多层背景
 * `linear-gradient(遮罩), url(图片) center/cover`。这样「区域图片背景」
 * 完全走官方 token 覆盖机制，无需触碰框架 DOM。
 *
 * @param {string} kind - none | color | url | upload。
 * @param {string} value - color 的 hex；url 的地址；upload 的服务端文件 id。
 * @param {number} opacity - 图片遮罩强度 0~0.9（越高文字越清晰）。
 * @param {(id: string) => string|null} resolveUploadUrl - upload 文件 id → 托管 URL。
 * @returns {string|null} CSS background 值；null = 不覆盖该区域。
 */
export function regionBackground(kind, value, opacity, resolveUploadUrl) {
  if (kind === 'color') {
    return /^#[0-9a-f]{6}$/i.test(String(value ?? '')) ? String(value) : null;
  }
  if (kind === 'url' || kind === 'upload') {
    const raw = kind === 'url' ? String(value ?? '') : (resolveUploadUrl?.(String(value ?? '')) ?? null);
    if (raw === null || raw === '') return null;
    if (kind === 'url' && !/^https?:\/\//i.test(raw)) return null; // 消费侧白名单
    const escaped = raw.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
    const image = `url("${escaped}") center/cover no-repeat`;
    const k = typeof opacity === 'number' && Number.isFinite(opacity) ? Math.min(0.9, Math.max(0, opacity)) : 0.35;
    if (k <= 0) return image;
    // 深色遮罩叠加在图片上（多背景：第一层在上），保证文字可读
    const shade = Number(k.toFixed(3));
    return `linear-gradient(rgba(12, 14, 18, ${shade}), rgba(12, 14, 18, ${shade})), ${image}`;
  }
  return null;
}

/**
 * 背景覆盖层（overrideTokens 的 {light,dark} 对；原壁纸层的超集）。
 *
 * 三部分叠加（同 token 后写覆盖先写）：
 *   1. 全局壁纸：主表面半透明透出壁纸（可读性规则——面板类保持不透明）；
 *   2. 对话列表背景（chatList ≠ none）→ 覆盖 --dsw-specific-sidebar-fill；
 *   3. 对话页面背景（chat ≠ none）→ 覆盖 --dsw-alias-bg-base。
 * 区域背景优先级高于全局壁纸：设了区域背景的区域不再透出全局壁纸。
 *
 * @param {object} prefs - normalizePrefs 之后的偏好。
 * @param {string} accent - 强调色 hex（保留签名一致，背景层不使用）。
 * @param {(scheme: 'light'|'dark') => string} resolveSchemeColor - 返回某配色的表面底色。
 * @param {(id: string) => string|null} resolveUploadUrl - upload 文件 id → 托管 URL。
 * @returns {Record<string, {light: string, dark: string}>|null} null = 无需覆盖（移除层）。
 */
export function backgroundOverrideTokens(prefs, accent, resolveSchemeColor, resolveUploadUrl) {
  const w = prefs.wallpaper;
  const out = {};
  const globalActive = w.kind !== 'none' && w.opacity > 0;
  if (globalActive) {
    const a = 1 - w.opacity;
    const clamp = (v) => Math.min(1, v);
    const tintFor = (scheme) => {
      if (w.fog === 'none') return resolveSchemeColor(scheme);
      const dark = w.fog === 'dark' || (w.fog === 'auto' && scheme === 'dark');
      return dark ? '#14161b' : '#f7f8fa';
    };
    const translucency = (baseByScheme, delta) => {
      const pair = {};
      for (const scheme of ['light', 'dark']) {
        pair[scheme] = cssToRgba(baseByScheme(scheme), clamp(a + delta));
      }
      return pair;
    };
    const tinted = (delta) => translucency((scheme) => tintFor(scheme), delta);
    out['--dsw-alias-bg-base'] = tinted(0);
    out['--dsw-alias-bg-layer-1'] = tinted(0.06);
    out['--dsw-alias-bg-module-platform'] = tinted(0.1);
    out['--dsw-alias-bg-multi-select'] = tinted(0.1);
    out['--dsw-specific-selector'] = tinted(0.1);
    out['--dsw-specific-tip'] = tinted(0.1);
    out['--dsw-specific-login-input'] = tinted(0.1);
    out['--dsw-specific-sidebar-fill'] = tinted(0.04);
    out['--dsw-specific-bubble'] = tinted(0.12);
    out['--dsw-specific-bubble-highlight'] = tinted(0.14);
    out['--dsw-specific-input-major'] = tinted(0.1);
    out['--dsw-alias-markdown-inline-code'] = tinted(0.16);
    out['--dsw-alias-markdown-code-block'] = tinted(0.2);
    out['--dsw-alias-markdown-code-block-banner'] = tinted(0.16);
    out['--dsw-alias-markdown-code-segment-unselected'] = tinted(0.14);
  }
  const pair = (value) => ({ light: value, dark: value });
  const chatListVal = regionBackground(
    prefs.chatList?.kind,
    prefs.chatList?.value,
    prefs.chatList?.opacity,
    resolveUploadUrl
  );
  if (chatListVal !== null) out['--dsw-specific-sidebar-fill'] = pair(chatListVal);
  const chatVal = regionBackground(
    prefs.chat?.kind,
    prefs.chat?.value,
    prefs.chat?.opacity,
    resolveUploadUrl
  );
  if (chatVal !== null) out['--dsw-alias-bg-base'] = pair(chatVal);
  return Object.keys(out).length > 0 ? out : null;
}
