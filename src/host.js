/**
 * dsh-skin-pack — Host 半。
 *
 * 职责：
 *   1. 以 owner scope 注册 `skin-pack` settings 命名空间（进程内读写不受
 *      浏览器 wire 白名单限制；数据落在 $DSH_HOME/settings.yaml）；
 *   2. 挂载 /skin-pack/* HTTP 路由（prefs 读写 / 壁纸上传与托管），
 *      这是浏览器半唯一的数据通道；
 *   3. tapIndex 注入预置引导：把持久化偏好与壁纸 URL 内联进首页，
 *      并修正 ui-theme 预置脚本对第三方主题 id 的配色判断
 *      （ui-theme 的 bootstrap 只认识 light/dark/system，皮肤主题 id
 *      如 'aurora-dark' 会被它误判成浅色 → 本脚本随后纠正，消除刷新闪白）。
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join, basename, resolve } from 'node:path';
import { settingsNamespace } from '@deepseek-ai/dsh-settings';
import { SETTINGS_NS, SkinPackSettingsSchema, normalizePrefs } from './shared/settings.js';
import { prefsResponse, readBody, sendError, sendJson, subPath, ROUTE_PREFIX } from './shared/contract.js';
import { BOOT_GLOBAL, parseThemeId } from './shared/constants.js';

/** ui-theme 插件自己的命名空间（读它持久化的 preference，做配色纠正）。 */
const THEME_NS = settingsNamespace('ui-theme');

/** 壁纸文件存放目录（$DSH_HOME/skin-pack/wallpapers）。 */
export function skinHome() {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'skin-pack');
}

/** 壁纸存储目录。 */
export function wallpaperDir() {
  return join(skinHome(), 'wallpapers');
}

/** 上传内容类型 → 扩展名（白名单）。 */
const CONTENT_TYPE_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

/** 上传大小上限。 */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** 合法壁纸文件名（服务端生成的 id，防路径穿越）。 */
const WALLPAPER_ID = /^[A-Za-z0-9._-]+$/;

/** 各扩展名的文件魔数（防伪造 content-type 上传非图片内容）。 */
const MAGIC_BYTES = {
  '.png': [0x89, 0x50, 0x4e, 0x47],
  '.jpg': [0xff, 0xd8, 0xff],
  '.gif': [0x47, 0x49, 0x46], // 'GIF'
  '.webp': null // RIFF....WEBP，见 sniffImage
};

/** 校验图片魔数是否与声明扩展名一致。 */
function sniffImage(buf, ext) {
  const magic = MAGIC_BYTES[ext];
  if (magic === null) {
    return (
      buf.length >= 12 &&
      buf.toString('latin1', 0, 4) === 'RIFF' &&
      buf.toString('latin1', 8, 12) === 'WEBP'
    );
  }
  if (buf.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) {
    if (buf[i] !== magic[i]) return false;
  }
  return true;
}

/** 解析当前壁纸的可访问 URL。 */
export function resolveWallpaperUrl(prefs) {
  const w = prefs.wallpaper;
  if (w.kind === 'upload' && w.value !== '') {
    if (!WALLPAPER_ID.test(w.value)) return null;
    return `${ROUTE_PREFIX}/wallpaper/${encodeURIComponent(w.value)}`;
  }
  if (w.kind === 'url' && w.value !== '') {
    if (/^https?:\/\//i.test(w.value)) return w.value;
  }
  return null;
}

/** 构造预置引导内联脚本。 */
export function buildBootScript(prefs, wallpaperUrl, themePref) {
  const parsed = parseThemeId(themePref);
  let darkExpr = 'null';
  if (parsed !== null) darkExpr = JSON.stringify(parsed.scheme === 'dark');
  else if (themePref === 'dark') darkExpr = 'true';
  else if (themePref === 'light') darkExpr = 'false';
  const payload = JSON.stringify({ prefs, wallpaperUrl }).replaceAll('<', '\\u003c');
  const systemFallback =
    "typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches";
  return `<script>window.${BOOT_GLOBAL} = ${payload}; (() => { const dark = ${darkExpr} === null ? (${systemFallback}) : ${darkExpr}; document.documentElement.style.colorScheme = dark ? 'dark' : 'light'; if (document.body) document.body.toggleAttribute('data-ds-dark-theme', dark); })()<\/script>`;
}

/** 把引导脚本插入 <body> 起始标签之后（与 ui-theme 的 bootstrap 同位，晚者生效）。 */
export function injectBootScript(html, script) {
  const body = /<body(?:\s[^>]*)?>/i.exec(html);
  if (body === null) return `${html}${script}`;
  const at = body.index + body[0].length;
  return `${html.slice(0, at)}${script}${html.slice(at)}`;
}

/**
 * 插件主体。
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx) {
  // 防御性幂等守卫：settings/webServer 的 register 对重复 (ns/kind,path) 立即抛错
  // （实测 rc.7：`already registered`）。Host 侧 HMR 若在旧 fiber 的 disposer
  // 生效前重跑 apply，会走到这里 —— 跳过并告警，而不是让整个插件行失败。
  ctx.inject(['settings'], (settingsCtx) => {
    try {
      settingsCtx.effect(() => settingsCtx.settings.register(SETTINGS_NS, SkinPackSettingsSchema), 'skin-pack: settings namespace');
    } catch (error) {
      ctx.logger?.warn?.(`skin-pack: settings namespace already registered (${error?.message})`);
    }
  });

  ctx.inject(['webServer'], (httpCtx) => {
    const handler = async (req, res) => {
      const method = req.method ?? 'GET';
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
      } catch {
        sendError(res, 400, 'bad request url');
        return;
      }
      const sub = subPath(pathname);
      try {
        if (sub === '/prefs' && method === 'GET') {
          const prefs = normalizePrefs(ctx.get('settings')?.get(SETTINGS_NS) ?? {});
          sendJson(res, 200, prefsResponse(prefs, resolveWallpaperUrl(prefs)));
          return;
        }
        if (sub === '/prefs' && method === 'PUT') {
          const body = await readBody(req, 64 * 1024);
          let parsed;
          try {
            parsed = JSON.parse(body.toString('utf8'));
          } catch {
            sendError(res, 400, 'invalid JSON body');
            return;
          }
          const prefs = normalizePrefs(parsed);
          const settings = ctx.get('settings');
          if (settings === void 0) {
            sendError(res, 503, 'settings service unavailable');
            return;
          }
          await settings.update(SETTINGS_NS, prefs);
          sendJson(res, 200, prefsResponse(prefs, resolveWallpaperUrl(prefs)));
          return;
        }
        if (sub === '/wallpaper' && method === 'POST') {
          const contentType = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
          const ext = CONTENT_TYPE_EXT[contentType];
          if (ext === void 0) {
            sendError(res, 415, `unsupported content-type "${contentType}" — upload png/jpeg/webp/gif`);
            return;
          }
          const body = await readBody(req, MAX_UPLOAD_BYTES);
          if (body.length === 0) {
            sendError(res, 400, 'empty upload');
            return;
          }
          if (!sniffImage(body, ext)) {
            sendError(res, 415, `upload content does not match declared type "${contentType}"`);
            return;
          }
          const dir = wallpaperDir();
          mkdirSync(dir, { recursive: true });
          const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
          writeFileSync(join(dir, name), body);
          sendJson(res, 200, { ok: true, url: `${ROUTE_PREFIX}/wallpaper/${name}` });
          return;
        }
        const match = /^\/wallpaper\/([^/]+)$/.exec(sub);
        if (match !== null && method === 'GET') {
          const id = match[1];
          if (!WALLPAPER_ID.test(id)) {
            sendError(res, 400, 'invalid wallpaper id');
            return;
          }
          const file = resolve(wallpaperDir(), basename(id));
          if (!existsSync(file) || !statSync(file).isFile()) {
            sendError(res, 404, 'wallpaper not found');
            return;
          }
          const ext = extname(file).slice(1);
          const type =
            (Object.entries(CONTENT_TYPE_EXT).find(([, e]) => e === `.${ext}`)?.[0]) ??
            'application/octet-stream';
          res.writeHead(200, {
            'content-type': type,
            // 防 MIME 嗅探：即使内容被伪造，浏览器也不会把响应当 HTML/脚本执行
            'x-content-type-options': 'nosniff',
            'cache-control': 'public, max-age=31536000, immutable'
          });
          res.end(readFileSync(file));
          return;
        }
        sendError(res, 404, `no route: ${method} ${sub}`);
      } catch (error) {
        ctx.logger?.warn?.(error);
        // readBody 超限已 req.destroy()，此时 res 可能已不可写，再 sendError 会二次抛错
        if (res.destroyed || res.writableEnded) return;
        sendError(res, 500, error instanceof Error ? error.message : String(error));
      }
    };

    httpCtx.effect(() => {
      try {
        return httpCtx.webServer.register({
          kind: 'prefix',
          path: ROUTE_PREFIX,
          handler
        });
      } catch (error) {
        ctx.logger?.warn?.(`skin-pack: routes already registered (${error?.message})`);
      }
    }, 'skin-pack: routes');

    httpCtx.effect(() => {
      try {
        return httpCtx.webServer.tapIndex((html) => {
          const settings = ctx.get('settings');
          const prefs = normalizePrefs(settings?.get(SETTINGS_NS) ?? {});
          const themePref = settings?.get(THEME_NS)?.preference;
          return injectBootScript(html, buildBootScript(prefs, resolveWallpaperUrl(prefs), themePref));
        });
      } catch (error) {
        ctx.logger?.warn?.(`skin-pack: prefs bootstrap already registered (${error?.message})`);
      }
    }, 'skin-pack: prefs bootstrap');
  });
}
