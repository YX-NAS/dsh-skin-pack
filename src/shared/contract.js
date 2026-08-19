/**
 * dsh-skin-pack — Host↔浏览器 HTTP 契约（同源，浏览器只跟自己的路由通信）。
 *
 * 设计约束：第三方插件的 settings 命名空间不在浏览器 wire 白名单内
 * （api-proxy 对白名单外的 namespace 一律返回 settings-not-exposed），
 * 所以持久化读写不走客户端 settings scope，而是：
 *   Host 持有 owner scope（进程内读写不受白名单限制）
 *   Browser 经本插件自己的 /skin-pack/* 路由读写
 * 数据最终都落在 $DSH_HOME/settings.yaml 的 skin-pack 分节。
 *
 * 本模块只被 Host 侧引用；客户端直接用 fetch 调路由，契约形状见 DESIGN.md。
 */
import { normalizePrefs } from './settings.js';
import { ROUTE_PREFIX } from './constants.js';

export { ROUTE_PREFIX };

/** 响应辅助：写 JSON。 */
export function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  });
  res.end(payload);
}

/** 响应辅助：写文本错误。 */
export function sendError(res, status, message) {
  sendJson(res, status, { ok: false, error: message });
}

/** 读取请求体（有上限，防止恶意大包）。 */
export function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limit) {
        fail(new Error('request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on('error', fail);
    // 客户端中途断开（无 'end'）：不挂死 handler（否则 await 永不返回）
    req.on('close', () => fail(new Error('request aborted')));
  });
}

/**
 * 解析 /skin-pack/* 请求 URL 中的子路径（去掉前缀与 query）。
 * @param {string} pathname - URL pathname。
 * @returns {string} 子路径，如 '/prefs'、'/wallpaper/abc.png'。
 */
export function subPath(pathname) {
  if (!pathname.startsWith(ROUTE_PREFIX)) return '';
  const rest = pathname.slice(ROUTE_PREFIX.length);
  return rest === '' ? '/' : rest;
}

/**
 * 把「裸偏好 + 壁纸资源 URL」拼成浏览器可消费的响应体。
 * @param {object} prefs - normalizePrefs 之后的偏好。
 * @param {string|null} wallpaperUrl - 壁纸的可访问 URL（upload 有、url 透传、none 为 null）。
 */
export function prefsResponse(prefs, wallpaperUrl) {
  return {
    ok: true,
    prefs: normalizePrefs(prefs),
    wallpaperUrl
  };
}
