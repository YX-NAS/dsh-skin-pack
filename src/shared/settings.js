/**
 * dsh-skin-pack — Host 侧设置契约（数据落在 $DSH_HOME/settings.yaml 的
 * skin-pack 分节）。浏览器侧受 settings wire 白名单限制读不到第三方
 * 命名空间，因此所有读写都经本插件自己的 HTTP 路由（见 contract.js）。
 *
 * 本模块只被 Host 侧引用（依赖 @deepseek-ai/schemastery），
 * 客户端 bundle 不得 import 它。
 */
import { settingsNamespace } from '@deepseek-ai/dsh-settings';
import z from '@deepseek-ai/schemastery';
import {
  ACCENT_HEX,
  BACKGROUND_KINDS,
  FAMILY_IDS,
  WALLPAPER_FITS,
  WALLPAPER_FOGS,
  WALLPAPER_KINDS
} from './constants.js';

/** 本插件 settings 命名空间（settings.yaml 分节键）。 */
export const SETTINGS_NS = settingsNamespace('skin-pack');

/** 区域背景 schema（对话列表 / 对话页面共用）。 */
const RegionSchema = z
  .object({
    /** 来源：none=跟随主题与全局壁纸 | color=纯色 | url/upload=图片。 */
    kind: z.union([...BACKGROUND_KINDS]).default('none'),
    /** color 的 hex；url 的地址；upload 的服务端文件 id。 */
    value: z.string().default(''),
    /** 图片遮罩强度 0~0.9（越高文字越清晰，图片越暗）。 */
    opacity: z.number().min(0).max(0.9).default(0.35)
  })
  .default({});

/** 可持久化的用户偏好 schema（schemastery；与 ui-theme 的 preference 并存）。 */
export const SkinPackSettingsSchema = z.object({
  /** 主题家族 id。 */
  family: z.string().default('aurora'),
  /** 配色模式：light | dark | system。 */
  scheme: z.union(['light', 'dark', 'system']).default('system'),
  /** 强调色 hex；'' 表示使用家族默认强调色。 */
  accent: z.string().default(''),
  /** 壁纸配置（全局背景，区域背景未设置时生效）。 */
  wallpaper: z
    .object({
      /** 来源：none | url | upload。 */
      kind: z.union([...WALLPAPER_KINDS]).default('none'),
      /** url 来源的地址，或 upload 的服务端文件 id（wallpaper/<id>）。 */
      value: z.string().default(''),
      /** 填充方式。 */
      fit: z.union([...WALLPAPER_FITS]).default('cover'),
      /** 表面透出强度 0~0.9（越高表面越透，壁纸越明显）。 */
      opacity: z.number().min(0).max(0.9).default(0.35),
      /** 遮罩模式。 */
      fog: z.union([...WALLPAPER_FOGS]).default('auto')
    })
    .default({}),
  /** 对话列表（侧边栏）背景。 */
  chatList: RegionSchema,
  /** 对话页面（中心区）背景。 */
  chat: RegionSchema,
  /** 动效配置。 */
  effects: z
    .object({
      /** 动效总开关（壁纸缓动 / 切换过渡 / 霓虹氛围）。 */
      enabled: z.boolean().default(true),
      /** 霓虹氛围（光斑漂移 / 扫描线），仅 cyberpunk 家族生效。 */
      neon: z.boolean().default(true)
    })
    .default({})
});

/** 用户偏好默认值（与 schema default 对齐，供 Host 无 settings 提供方时兜底）。 */
export const DEFAULT_PREFS = Object.freeze({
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

/** 规整一个区域背景对象（净化 + 缺省回填）。 */
function normalizeRegion(region) {
  const src = region && typeof region === 'object' ? region : {};
  return {
    kind: BACKGROUND_KINDS.includes(src.kind) ? src.kind : 'none',
    value: typeof src.value === 'string' ? src.value.slice(0, 2048) : '',
    opacity:
      typeof src.opacity === 'number' && Number.isFinite(src.opacity)
        ? Math.min(0.9, Math.max(0, src.opacity))
        : DEFAULT_PREFS.chatList.opacity
  };
}

/**
 * 把任意「半路值」规整成完整偏好对象（缺省字段回填默认值）。
 * 同时承担 Host 侧对 HTTP 请求体的净化，避免脏数据写进 settings.yaml。
 * @param {unknown} value - 解析后的 JSON 值。
 * @returns {object} 完整偏好对象。
 */
export function normalizePrefs(value) {
  const src = value && typeof value === 'object' ? value : {};
  const wallpaper = src.wallpaper && typeof src.wallpaper === 'object' ? src.wallpaper : {};
  // 强调色必须为合法 6 位 hex（'' = 家族默认）；脏值一律回落默认，
  // 防止 accentOverrideTokens 输出非法 CSS 值（P1-2）。
  const accent = typeof src.accent === 'string' ? src.accent.trim().slice(0, 32) : '';
  return {
    family: FAMILY_IDS.includes(src.family) ? src.family : DEFAULT_PREFS.family,
    scheme: ['light', 'dark', 'system'].includes(src.scheme) ? src.scheme : DEFAULT_PREFS.scheme,
    accent: ACCENT_HEX.test(accent) ? accent : '',
    wallpaper: {
      kind: WALLPAPER_KINDS.includes(wallpaper.kind) ? wallpaper.kind : 'none',
      // kind:'url' 的 value 只做长度截断，不做 scheme 白名单：输入框逐字
      // 输入时的中间态（如 'h'）若被清空会打断打字；真正的 http(s) 白名单
      // 在消费侧执行（Host resolveWallpaperUrl / 客户端 syncWallpaper），
      // 脏值最多存盘、永不进 CSS。
      value: typeof wallpaper.value === 'string' ? wallpaper.value.slice(0, 2048) : '',
      fit: WALLPAPER_FITS.includes(wallpaper.fit) ? wallpaper.fit : 'cover',
      opacity:
        typeof wallpaper.opacity === 'number' && Number.isFinite(wallpaper.opacity)
          ? Math.min(0.9, Math.max(0, wallpaper.opacity))
          : DEFAULT_PREFS.wallpaper.opacity,
      fog: WALLPAPER_FOGS.includes(wallpaper.fog) ? wallpaper.fog : 'auto'
    },
    chatList: normalizeRegion(src.chatList),
    chat: normalizeRegion(src.chat),
    effects: {
      enabled: typeof src.effects?.enabled === 'boolean' ? src.effects.enabled : DEFAULT_PREFS.effects.enabled,
      neon: typeof src.effects?.neon === 'boolean' ? src.effects.neon : DEFAULT_PREFS.effects.neon
    }
  };
}
