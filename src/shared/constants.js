/**
 * dsh-skin-pack — 纯常量（无任何外部依赖，Host 与 Client 共用）。
 * 这是客户端 bundle 与 Host 侧共享的「契约面」：客户端 bundle 的
 * 构建约束是除 seed 模块（react 等）外一切都要打进单文件，因此
 * 本模块必须保持零 import。
 */

/**
 * 内置主题家族 id（每家族注册 light/dark 两个主题定义）。
 * 注意：FAMILY_IDS 必须与 palettes.js 的 FAMILIES 键完全一致——
 * buildThemeDefinitions 与设置面板（client.js SkinSection）都按此迭代。
 */
export const FAMILY_IDS = ['aurora', 'amber', 'mono', 'qq2008', 'cyberpunk'];

/** 霓虹氛围专属家族（光斑漂移 / 扫描线等赛博动效仅此家族生效）。 */
export const NEON_FAMILY = 'cyberpunk';

/** 合法强调色 hex（'' = 家族默认）；normalizePrefs 净化与客户端取色器共用。 */
export const ACCENT_HEX = /^#[0-9a-f]{6}$/i;

/** 主题定义 id 构造：家族 × 配色模式（如 'aurora-light'）。 */
export function themeId(family, scheme) {
  return `${family}-${scheme}`;
}

/**
 * 从 ui-theme 持久化的 preference id 反推家族/模式。
 * @param {string} id - 主题 id 或 'system'。
 * @returns {{family: string, scheme: 'light'|'dark'}|null}
 */
export function parseThemeId(id) {
  if (typeof id !== 'string') return null;
  const idx = id.lastIndexOf('-');
  if (idx === -1) return null;
  const family = id.slice(0, idx);
  const scheme = id.slice(idx + 1);
  if (!FAMILY_IDS.includes(family)) return null;
  if (scheme !== 'light' && scheme !== 'dark') return null;
  return { family, scheme };
}

/** 壁纸填充方式。 */
export const WALLPAPER_FITS = ['cover', 'contain', 'stretch'];
/** 遮罩模式：auto = 跟随当前配色（浅色白雾 / 深色黑雾）。 */
export const WALLPAPER_FOGS = ['auto', 'light', 'dark', 'none'];
/** 壁纸来源。 */
export const WALLPAPER_KINDS = ['none', 'url', 'upload'];

/** 区域背景来源（对话列表 / 对话页面）：none=跟随主题与全局壁纸；color=纯色；url/upload=图片。 */
export const BACKGROUND_KINDS = ['none', 'color', 'url', 'upload'];

/** 区域背景纯色预设（对话列表 / 对话页面取色板）。 */
export const REGION_COLOR_PRESETS = ['#ffffff', '#f2f3f5', '#1a1b1e', '#0e0f11', '#f6f7fb', '#10141d'];

/** 本插件路由前缀（webServer.register kind:'prefix' 挂载）。 */
export const ROUTE_PREFIX = '/skin-pack';

/** 预置引导 JSON 的全局键（Host tapIndex 注入，Client 同步读取）。 */
export const BOOT_GLOBAL = '__DSH_SKIN_BOOT__';

/** 设置 UI 的 locale 命名空间（ctx.locale.register）。 */
export const LOCALE_NS = 'settings.skin';

/** 皮肤设置面板在 General 设置区 item 槽里的排序（Appearance=10，本面板=20）。 */
export const SETTINGS_SLOT_ORDER = 20;

/** overrideTokens 各覆盖层的 source 标识（也是排查入口）。 */
export const LAYER_FAMILY = 'skin-pack:family';
export const LAYER_ACCENT = 'skin-pack:accent';
export const LAYER_WALLPAPER = 'skin-pack:wallpaper';
