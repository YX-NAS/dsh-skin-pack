#!/usr/bin/env node
/**
 * dsh-skin-pack 离线验证（零依赖，node 内置 + vm 垫片）。
 *
 * 覆盖：
 *   1. 调色板：6 个主题定义 × 89 token 全覆盖、颜色可解析、家族层双值对；
 *   2. 契约常量：ACCENT_HEX 等（零依赖，可离线断言）；
 *   3. Host 纯函数：themeId/parseThemeId/subPath/normalizePrefs/buildBootScript
 *      （依赖 @deepseek-ai 包；未安装时跳过，npm install 或 profile 内运行）；
 *   4. 客户端 bundle（dist/client.js）：在 vm 垫片里跑 apply()，断言
 *      - 覆盖层三层应用 + 签名去重（同值不重建、新值替换、opacity 0 走 dispose）；
 *      - store 句柄契约（defineStore 形状：create() / actions / getSnapshot）；
 *      - scheme 分叉同步（theme/change → 一次 PUT；同值/第三方 id 零操作）；
 *      - PUT 失败真实回滚（GET 服务端真值恢复 + error 提示）；
 *      - 乱序回包守卫（旧提交的回包不覆盖新提交）；
 *      - fog:none 取家族底色（FAMILIES 直读，非 theme.getTheme().themes）；
 *      - 卸载清理（覆盖层 + 壁纸 DOM + 样式标签）；
 *      - 三层同 source 替换（替换不先调旧 disposer）、dispose 幂等、
 *        多动作序列下签名去重（每层每次变更恰好一次 overrideTokens）；
 *      - 壁纸 DOM：kind 切换（none/url/upload）、fit 切换、URL 含引号转义、
 *        消费侧 http(s) 白名单（javascript: 不进 CSS）；
 *      - 上传：不支持的类型在 fetch 前拒绝（error.upload 且不改当前壁纸）、
 *        成功路径（kind → upload、URL 写入 DOM、PUT 持久化）；
 *   5. Host 路由级：/prefs 读写净化、无效 JSON 400、上传 415（类型/魔数）、
 *      非法 wallpaper id 400、路径穿越 404、上传成功 + nosniff 响应；
 *   6. 打包器约束：非 seed 外部 import 必须让构建失败（临时构造用例后还原）。
 *
 * 用法：node scripts/build-client.mjs --check && node tests/verify.mjs
 */
import { readFileSync, writeFileSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import vm from 'node:vm';
import assert from 'node:assert';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/* ── 1. 调色板 ─────────────────────────────────────────────── */
import {
  buildThemeDefinitions,
  familyOverrideTokens,
  accentOverrideTokens,
  backgroundOverrideTokens,
  regionBackground,
  TOKEN_ROLES
} from '../src/themes/palettes.js';
import { parseColor } from '../src/shared/color.js';

const defs = buildThemeDefinitions();
assert.equal(defs.length, 10, '5 家族 × 2 配色 = 10 个主题定义');
assert.ok(defs.some((d) => d.id === 'qq2008-light'), 'QQ2008 家族已注册');
assert.ok(defs.some((d) => d.id === 'qq2008-dark'), 'QQ2008 深色已注册');
assert.ok(defs.some((d) => d.id === 'cyberpunk-light'), 'Cyberpunk 家族已注册');
assert.ok(defs.some((d) => d.id === 'cyberpunk-dark'), 'Cyberpunk 深色已注册');
for (const def of defs) {
  assert.equal(Object.keys(def.tokens).length, Object.keys(TOKEN_ROLES).length, `${def.id} token 全覆盖`);
  for (const [name, value] of Object.entries(def.tokens)) {
    assert.ok(parseColor(value), `${def.id} ${name} 是合法颜色: ${value}`);
  }
}
const fam = familyOverrideTokens('aurora');
assert.equal(Object.keys(fam).length, 89);
assert.equal(typeof fam['--dsw-alias-bg-base'].light, 'string');
assert.equal(typeof fam['--dsw-alias-bg-base'].dark, 'string');

// 背景层：全局壁纸半透明
const basePrefs = {
  wallpaper: { kind: 'url', value: 'x', fit: 'cover', opacity: 0.35, fog: 'auto' },
  chatList: { kind: 'none', value: '', opacity: 0.35 },
  chat: { kind: 'none', value: '', opacity: 0.35 }
};
const wp = backgroundOverrideTokens(basePrefs, '', (s) => (s === 'dark' ? '#14161b' : '#f7f8fa'), () => null);
assert.ok(wp !== null && wp['--dsw-alias-bg-base'].light.includes('0.65'));
assert.equal(backgroundOverrideTokens({ ...basePrefs, wallpaper: { ...basePrefs.wallpaper, kind: 'none' } }, '', () => '#fff', () => null), null);

// 区域背景：regionBackground 各 kind
assert.equal(regionBackground('none', 'x', 0.35, () => null), null);
assert.equal(regionBackground('color', '#123abc', 0.35, () => null), '#123abc');
assert.equal(regionBackground('color', '#12', 0.35, () => null), null, '非法 hex 拒绝');
assert.equal(regionBackground('url', 'javascript:alert(1)', 0.35, () => null), null, 'url 消费侧 http(s) 白名单');
assert.ok(
  regionBackground('url', 'https://x/y.png', 0.35, () => null).startsWith('linear-gradient(rgba(12, 14, 18, 0.35)'),
  'url + 遮罩 → 多背景 gradient+url'
);
assert.ok(
  regionBackground('url', 'https://x/y.png', 0, () => null).startsWith('url('),
  'opacity 0 → 无遮罩纯图片'
);
const upVal = regionBackground('upload', 'abc.png', 0.35, () => '/skin-pack/wallpaper/abc.png');
assert.ok(upVal.includes('url("/skin-pack/wallpaper/abc.png")'), 'upload 经 resolveUploadUrl 解析为托管 URL');
assert.equal(regionBackground('upload', 'abc.png', 0.35, () => null), null, 'upload 无解析器 → null');
assert.equal(regionBackground('upload', '../evil', 0.35, (id) => (id.includes('..') ? null : id)), null, 'upload 穿越 id → null');
assert.ok(
  regionBackground('url', 'https://x/y.png', 0.35, () => null).includes('url("https://x/y.png")'),
  'URL 原样进 CSS'
);
assert.ok(
  regionBackground('url', 'https://x/a"b.png', 0.35, () => null).includes('a\\"b'),
  'URL 双引号转义'
);

// 区域背景优先级：chatList → sidebar-fill；chat → bg-base；均不透全局壁纸
const regionPrefs = {
  wallpaper: { kind: 'url', value: 'w', fit: 'cover', opacity: 0.35, fog: 'auto' },
  chatList: { kind: 'color', value: '#1a1b1e', opacity: 0.35 },
  chat: { kind: 'url', value: 'https://x/chat.png', opacity: 0.5 }
};
const rp = backgroundOverrideTokens(regionPrefs, '', (s) => (s === 'dark' ? '#14161b' : '#f7f8fa'), (id) => `/skin-pack/wallpaper/${id}`);
assert.equal(rp['--dsw-specific-sidebar-fill'].light, '#1a1b1e', 'chatList 纯色覆盖 sidebar-fill');
assert.equal(rp['--dsw-specific-sidebar-fill'].dark, '#1a1b1e', '区域值不随配色变（双值相同）');
assert.ok(rp['--dsw-alias-bg-base'].light.includes('https://x/chat.png'), 'chat 图片覆盖 bg-base');
assert.ok(!rp['--dsw-alias-bg-base'].light.includes('0.65'), '区域背景不透全局壁纸');
console.log('✓ 调色板：10 定义（含 QQ2008/Cyberpunk）× 89 token；背景层/区域背景（颜色·图片·遮罩·优先级）正确');

/* ── 2. 契约常量（零依赖，离线可跑） ─────────────────────────── */
import { ACCENT_HEX, themeId, parseThemeId, ROUTE_PREFIX } from '../src/shared/constants.js';
assert.ok(ACCENT_HEX.test('#12ab34'), '合法 hex 通过');
assert.ok(ACCENT_HEX.test('#FF5722'), '大写 hex 通过');
assert.ok(!ACCENT_HEX.test('zzz'), '非 hex 拒绝');
assert.ok(!ACCENT_HEX.test('#12345'), '5 位拒绝');
assert.ok(!ACCENT_HEX.test('#1234567'), '7 位拒绝');
assert.equal(themeId('amber', 'dark'), 'amber-dark');
console.log('✓ 契约常量：ACCENT_HEX / themeId');

/* ── 3. Host 纯函数（依赖 @deepseek-ai 包；npm install 后或 profile 内可用） ── */
try {
  const [{ subPath }, { normalizePrefs, DEFAULT_PREFS }, { buildBootScript, injectBootScript, resolveWallpaperUrl }] = await Promise.all([
    import('../src/shared/contract.js'),
    import('../src/shared/settings.js'),
    import('../src/host.js')
  ]);
  assert.deepEqual(parseThemeId('mono-light'), { family: 'mono', scheme: 'light' });
  assert.equal(parseThemeId('system'), null);
  assert.equal(subPath('/skin-pack/prefs'), '/prefs');
  const clamped = normalizePrefs({ family: 'amber', wallpaper: { opacity: 9.9, fit: 'bogus' } });
  assert.equal(clamped.wallpaper.opacity, 0.9);
  assert.equal(clamped.wallpaper.fit, 'cover');
  // P1-2：accent hex 校验（脏值回落 ''）
  assert.equal(normalizePrefs({ accent: 'zzz' }).accent, '', '脏 accent 回落空串');
  assert.equal(normalizePrefs({ accent: '#12ab34' }).accent, '#12ab34', '合法 accent 保留');
  assert.equal(normalizePrefs({ accent: '#FF5722' }).accent, '#FF5722', '大写合法');
  assert.equal(normalizePrefs({ accent: ' #12ab34 ' }).accent, '#12ab34', '首尾空白容忍');
  assert.ok(buildBootScript(clamped, null, 'aurora-dark').includes("'dark'"));
  assert.ok(buildBootScript(clamped, null, 'system').includes('prefers-color-scheme'));

  /* 3.1 边界输入：normalizePrefs 各种脏值全字段兜底（不抛、不写脏、不改入参） */
  const defShape = JSON.parse(JSON.stringify(DEFAULT_PREFS));
  for (const dirty of [null, undefined, 'x', 42, [], true, () => {}]) {
    assert.deepEqual(JSON.parse(JSON.stringify(normalizePrefs(dirty))), defShape, `normalizePrefs(${String(dirty)}) 回落默认`);
  }
  assert.equal(normalizePrefs({ family: 'hacker' }).family, 'aurora', '非法 family 回落 aurora');
  assert.equal(normalizePrefs({ scheme: 'weird' }).scheme, 'system', '非法 scheme 回落 system');
  assert.equal(normalizePrefs({ accent: '#GGGGGG' }).accent, '', '非 hex accent 回落空串');
  assert.equal(normalizePrefs({ accent: 123 }).accent, '', '非字符串 accent 回落空串');
  assert.equal(normalizePrefs({ accent: '#12345' }).accent, '', '5 位 hex 拒绝');
  assert.equal(normalizePrefs({ wallpaper: null }).wallpaper.kind, 'none', 'wallpaper 非对象回落 none');
  assert.equal(normalizePrefs({ wallpaper: { kind: 'javascript' } }).wallpaper.kind, 'none', '非法 kind 回落 none');
  assert.equal(normalizePrefs({ wallpaper: { value: 123 } }).wallpaper.value, '', '非字符串 value 回落空串');
  assert.equal(normalizePrefs({ wallpaper: { value: 'x'.repeat(3000) } }).wallpaper.value.length, 2048, 'value 截断到 2048');
  assert.equal(normalizePrefs({ wallpaper: { opacity: Number.NaN } }).wallpaper.opacity, 0.35, 'NaN opacity 回落默认');
  assert.equal(normalizePrefs({ wallpaper: { opacity: Infinity } }).wallpaper.opacity, 0.35, 'Infinity opacity 回落默认');
  assert.equal(normalizePrefs({ wallpaper: { opacity: '0.5' } }).wallpaper.opacity, 0.35, '字符串 opacity 回落默认');
  assert.equal(normalizePrefs({ wallpaper: { opacity: -1 } }).wallpaper.opacity, 0, '负 opacity clamp 到 0');
  assert.equal(normalizePrefs({ wallpaper: { opacity: 0.95 } }).wallpaper.opacity, 0.9, '超 0.9 clamp 到 0.9');
  assert.equal(normalizePrefs({ wallpaper: { fog: 'x' } }).wallpaper.fog, 'auto', '非法 fog 回落 auto');
  assert.equal(normalizePrefs({ wallpaper: { fit: 'x' } }).wallpaper.fit, 'cover', '非法 fit 回落 cover');
  // 区域背景（chatList / chat）：缺省回落 none；脏 kind / 非法 hex / 越界 opacity 各自兜底
  const regDef = { kind: 'none', value: '', opacity: 0.35 };
  assert.deepEqual(normalizePrefs({}).chatList, regDef, 'chatList 缺省回落 none');
  assert.deepEqual(normalizePrefs({}).chat, regDef, 'chat 缺省回落 none');
  assert.equal(normalizePrefs({ chatList: { kind: 'javascript' } }).chatList.kind, 'none', 'chatList 非法 kind 回落 none');
  assert.equal(normalizePrefs({ chatList: { kind: 'color', value: 'zzz' } }).chatList.value, 'zzz', '区域 color 的 value 只截断不清空（hex 校验在消费侧 regionBackground）');
  assert.equal(normalizePrefs({ chat: { opacity: 5 } }).chat.opacity, 0.9, 'chat 越界 opacity clamp 到 0.9');
  assert.equal(normalizePrefs({ chat: { value: 'x'.repeat(3000) } }).chat.value.length, 2048, 'chat value 截断到 2048');
  // 动效（effects）：布尔净化
  assert.deepEqual(normalizePrefs({}).effects, { enabled: true, neon: true }, 'effects 缺省全开');
  assert.equal(normalizePrefs({ effects: { enabled: 'yes' } }).effects.enabled, true, '非布尔 enabled 回落默认');
  assert.equal(normalizePrefs({ effects: { enabled: false } }).effects.enabled, false, '合法 false 保留');
  assert.equal(normalizePrefs({ effects: { neon: 1 } }).effects.neon, true, '非布尔 neon 回落默认');
  assert.equal(normalizePrefs({ effects: null }).effects.neon, true, 'effects 非对象回落默认');
  const inputObj = { family: 'amber' };
  const normalized = normalizePrefs(inputObj);
  assert.equal(inputObj.family, 'amber', 'normalizePrefs 不修改入参');
  assert.ok(normalized !== inputObj, 'normalizePrefs 返回新对象');
  console.log('✓ normalizePrefs 边界：null/非对象/非法 family/scheme/accent/kind/fit/fog/opacity(±∞/NaN/字符串/clamp)/value 截断 全部回落默认');

  /* 3.2 URL 注入字符：引导脚本必须转义 </script>（payload 内 < → \u003c） */
  const evil = normalizePrefs({
    family: 'aurora',
    scheme: 'dark',
    accent: '"><script>alert(1)</script>',
    wallpaper: { kind: 'url', value: '</script><script>alert(1)</script>', fit: 'cover', opacity: 0.35, fog: 'auto' }
  });
  const bootScript = buildBootScript(evil, null, 'dark');
  assert.ok(bootScript.includes('\\u003c/script>'), 'payload 中 < 被转义为 \\u003c（原 </script> 无字面 <）');
  assert.equal(bootScript.split('</script>').length - 1, 1, '仅结尾包裹的 </script> 存在（payload 无注入点）');
  assert.equal(bootScript.split('<script>').length - 1, 1, '仅开头包裹的 <script> 存在');
  assert.equal(evil.accent, '', '注入式 accent 被净化');
  assert.equal(buildBootScript(normalizePrefs({}), null, 'light').includes('false'), true, 'themePref light → dark=false');
  assert.ok(buildBootScript(normalizePrefs({}), null, undefined).includes('matchMedia'), 'themePref 缺失 → 跟随系统');
  assert.equal(buildBootScript(normalizePrefs({}), null, 'hacker-id').includes('matchMedia'), true, '未知主题 id → 跟随系统');

  /* 3.3 resolveWallpaperUrl 消费侧白名单与 id 校验 */
  assert.equal(resolveWallpaperUrl({ wallpaper: { kind: 'url', value: 'javascript:alert(1)' } }), null, 'javascript: 不产生壁纸 URL');
  assert.equal(resolveWallpaperUrl({ wallpaper: { kind: 'url', value: 'https://x/y.png' } }), 'https://x/y.png', 'https URL 透传');
  assert.equal(resolveWallpaperUrl({ wallpaper: { kind: 'upload', value: '../etc/passwd' } }), null, '非法上传 id 不产生 URL');
  assert.equal(resolveWallpaperUrl({ wallpaper: { kind: 'upload', value: 'a-b_c.1.png' } }), '/skin-pack/wallpaper/a-b_c.1.png', '合法 id 转托管 URL');
  assert.equal(resolveWallpaperUrl({ wallpaper: { kind: 'none', value: '' } }), null, 'kind none 无 URL');
  assert.equal(injectBootScript('<html><body>hi</body></html>', '<script>x</script>'), '<html><body><script>x</script>hi</body></html>', '引导脚本插入 body 起始标签后');

  /* 3.4 Host 路由级（用 fake ctx 捕获 webServer handler 直接驱动） */
  {
    const settingsStore = {};
    const settings = {
      get(ns) { return settingsStore[ns]; },
      update(ns, value) { settingsStore[ns] = value; },
      register(ns, schema) { this.ns = ns; this.schema = schema; return () => {}; }
    };
    let routeCfg = null;
    let tapFn = null;
    const httpCtx = {
      webServer: {
        register(cfg) { routeCfg = cfg; return () => {}; },
        tapIndex(fn) { tapFn = fn; return () => {}; }
      },
      effect(fn) { return fn(); }
    };
    const fakeCtx = {
      inject(deps, cb) { cb(deps.includes('settings') ? { effect: (fn) => fn(), settings } : httpCtx); },
      get(key) { return key === 'settings' ? settings : undefined; },
      logger: { warn() {} }
    };
    const { apply: applyHost } = await import('../src/host.js');
    applyHost(fakeCtx);
    assert.ok(routeCfg && routeCfg.kind === 'prefix' && routeCfg.path === ROUTE_PREFIX, 'webServer 路由已注册');
    assert.equal(typeof routeCfg.handler, 'function');
    assert.equal(typeof tapFn, 'function', 'tapIndex 已注册');
    const handler = routeCfg.handler;

    const makeReq = (method, url, headers = {}, body = null) => {
      const req = new EventEmitter();
      req.method = method;
      req.url = url;
      req.headers = headers;
      req.destroyed = false;
      req.destroy = () => { req.destroyed = true; req.emit('close'); };
      if (body !== null) queueMicrotask(() => { req.emit('data', body); req.emit('end'); });
      return req;
    };
    const makeRes = () => {
      const res = { destroyed: false, writableEnded: false, status: 0, headers: {}, chunks: [] };
      res.writeHead = (status, headers) => { res.status = status; res.headers = headers; };
      res.end = (data) => {
        res.writableEnded = true;
        if (data !== void 0 && data !== null) res.chunks.push(data);
      };
      // 字符串 JSON 直接可读；二进制（壁纸回读）按 latin1 拼接不失真
      Object.defineProperty(res, 'body', {
        get() {
          return Buffer.concat(res.chunks.map((c) => (Buffer.isBuffer(c) ? c : Buffer.from(String(c))))).toString('latin1');
        }
      });
      return res;
    };
    const call = async (method, url, headers, body) => {
      const res = makeRes();
      await handler(makeReq(method, url, headers, body), res);
      await new Promise((r) => setTimeout(r, 0));
      return res;
    };

    // GET /prefs：空 settings → 规范化默认
    let res = await call('GET', '/skin-pack/prefs');
    assert.equal(res.status, 200);
    let body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.deepEqual(body.prefs, defShape, 'GET /prefs 返回规范化默认');
    assert.equal(body.wallpaperUrl, null);
    // PUT /prefs：非法 JSON → 400
    res = await call('PUT', '/skin-pack/prefs', { 'content-type': 'application/json' }, Buffer.from('not json'));
    assert.equal(res.status, 400, '无效 JSON 拒绝');
    // PUT /prefs：脏值 → 200 且落盘前已净化（settings.update 收到规范化值）
    res = await call('PUT', '/skin-pack/prefs', { 'content-type': 'application/json' }, Buffer.from(JSON.stringify({ family: 'x', accent: 'zzz', wallpaper: { opacity: 5 } })));
    assert.equal(res.status, 200);
    body = JSON.parse(res.body);
    assert.equal(body.prefs.family, 'aurora', 'PUT 脏 family 净化');
    assert.equal(body.prefs.accent, '', 'PUT 脏 accent 净化');
    assert.equal(body.prefs.wallpaper.opacity, 0.9, 'PUT opacity clamp');
    assert.equal(settingsStore['skin-pack'].accent, '', 'settings.update 收到净化后的值');
    // POST /wallpaper：类型白名单拒绝
    res = await call('POST', '/skin-pack/wallpaper', { 'content-type': 'text/plain' }, Buffer.from('hello'));
    assert.equal(res.status, 415, '非图片 content-type 拒绝');
    // POST /wallpaper：声明 image/png 但魔数不符 → 415
    res = await call('POST', '/skin-pack/wallpaper', { 'content-type': 'image/png' }, Buffer.from('not-a-real-png'));
    assert.equal(res.status, 415, '魔数不符拒绝');
    // POST /wallpaper：空 body → 400
    res = await call('POST', '/skin-pack/wallpaper', { 'content-type': 'image/png' }, Buffer.alloc(0));
    assert.equal(res.status, 400, '空上传拒绝');
    // POST /wallpaper：合法 PNG → 200 + 落盘 + 可回读（nosniff / immutable）
    const tmpHome = join(ROOT, 'tests', '.tmp-home');
    const prevDshHome = process.env.DSH_HOME;
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('PNGDATA')]);
    try {
      process.env.DSH_HOME = tmpHome;
      res = await call('POST', '/skin-pack/wallpaper', { 'content-type': 'image/png' }, png);
      assert.equal(res.status, 200, '合法 PNG 上传成功');
      body = JSON.parse(res.body);
      assert.equal(body.ok, true);
      const upUrl = body.url;
      assert.ok(/^\/skin-pack\/wallpaper\/[\w.-]+\.png$/.test(upUrl), `上传 URL 形状: ${upUrl}`);
      res = await call('GET', upUrl);
      assert.equal(res.status, 200, '上传的壁纸可回读');
      assert.equal(res.headers['content-type'], 'image/png');
      assert.equal(res.headers['x-content-type-options'], 'nosniff', '响应带 nosniff');
      assert.ok(res.headers['cache-control']?.includes('immutable'), '一年缓存');
      assert.equal(res.body, png.toString('latin1'), '回读字节一致');
    } finally {
      if (prevDshHome === void 0) delete process.env.DSH_HOME;
      else process.env.DSH_HOME = prevDshHome;
      rmSync(tmpHome, { recursive: true, force: true });
    }
    // GET /wallpaper/<非法 id>：URL 规范化吃掉字面 '..'，编码变体落到 400/404 守卫
    res = await call('GET', '/skin-pack/wallpaper/..');
    assert.ok([400, 404].includes(res.status), `字面 .. 被 URL 规范化（400/404，不 200）: ${res.status}`);
    res = await call('GET', '/skin-pack/wallpaper/%2e%2e%2fsecret');
    assert.ok([400, 404].includes(res.status), `编码穿越 %2e%2e%2f 被拒: ${res.status}`);
    res = await call('GET', '/skin-pack/wallpaper/bad%22id');
    assert.equal(res.status, 400, '非法 wallpaper id（引号）拒绝');
    res = await call('GET', '/skin-pack/wallpaper/nope.png');
    assert.equal(res.status, 404, '不存在的壁纸 404');
    // 未知子路径 → 404
    res = await call('GET', '/skin-pack/whatever');
    assert.equal(res.status, 404, '未知路由 404');
    console.log('✓ Host 路由：/prefs 读写净化 / 400 JSON / 415 类型+魔数 / 上传落盘+nosniff / 非法 id 400 / 穿越与未知路由 404');
  }

  console.log('✓ Host 纯函数：id 解析 / 路径 / 规整（含 accent 校验）/ 引导脚本 / 边界输入 / 注入转义 / 路由级');
} catch (error) {
  if (error.code === 'ERR_MODULE_NOT_FOUND') {
    console.log('… Host 纯函数：跳过（未安装 @deepseek-ai 依赖；npm install 或在 profile 内运行）');
  } else {
    throw error;
  }
}

/* ── 4. 客户端 bundle apply（vm 垫片） ──────────────────────── */
const bundlePath = join(ROOT, 'dist', 'client.js');
assert.ok(existsSync(bundlePath), '请先构建：node scripts/build-client.mjs');
const source = readFileSync(bundlePath, 'utf8');

const styleTags = [];
const wallpaperDiv = { style: {}, className: '', remove() { this.removed = true; } };
// 页面级元素（霓虹氛围层等插件自有 DOM）挂在 body.children，remove 从中移除。
// 语义对齐真实 DOM：createElement 仅创建（不挂载），appendChild 幂等挂载。
const bodyChildren = [];
const pageEl = (id) => {
  const el = {
    id,
    className: '',
    style: {},
    dataset: {},
    children: [],
    append(...nodes) {
      for (const n of nodes) this.children.push(n);
    },
    remove() {
      const at = bodyChildren.indexOf(el);
      if (at !== -1) bodyChildren.splice(at, 1);
    }
  };
  return el;
};
let setThemeCalls = [];
const layerCalls = [];
const registered = {};
const themeListeners = [];
let fetchLog = [];
let fetchImpl = null;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** 模拟 PUT 成功：回显规范化后的 prefs（近似 Host prefsResponse +
 *  resolveWallpaperUrl：url 透传、upload 转托管 URL、其余为 null）。 */
const echoPrefs = (body) => {
  const w = body.wallpaper;
  let wallpaperUrl = null;
  if (w.kind === 'upload' && /^[A-Za-z0-9._-]+$/.test(w.value)) {
    wallpaperUrl = `${ROUTE_PREFIX}/wallpaper/${w.value}`;
  } else if (w.kind === 'url' && /^https?:\/\//i.test(w.value)) {
    wallpaperUrl = w.value;
  }
  return {
    ok: true,
    status: 200,
    json: async () => ({ ok: true, prefs: body, wallpaperUrl })
  };
};

/** DefineStore 最小垫片（形状对齐 dsh-client-runtime：create() → 实例）。 */
function defineStoreShim(decl) {
  return {
    spec: decl,
    create() {
      let state = decl.init();
      const listeners = new Set();
      const actions = {};
      for (const [key, mutate] of Object.entries(decl.actions ?? {})) {
        actions[key] = (...params) => {
          const draft = structuredClone(state);
          mutate(draft, ...params);
          state = draft;
          for (const listener of [...listeners]) listener();
        };
      }
      const subscribe = (fn) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      };
      return {
        actions,
        getSnapshot: () => state,
        subscribe,
        store: { getSnapshot: () => state, subscribe }
      };
    }
  };
}

const fakeDocument = {
  createElement(tag) {
    if (tag === 'style') {
      const el = {
        dataset: {},
        textContent: '',
        remove() {
          const at = styleTags.indexOf(el);
          if (at !== -1) styleTags.splice(at, 1);
        }
      };
      styleTags.push(el);
      return el;
    }
    return pageEl(''); // 普通元素（霓虹层等）挂在 body.children
  },
  getElementById(id) {
    if (id === 'dsh-skin-wallpaper') return wallpaperDiv;
    return bodyChildren.find((el) => el.id === id) ?? null;
  },
  body: {
    dataset: {},
    children: bodyChildren,
    appendChild(el) {
      if (bodyChildren.indexOf(el) === -1) bodyChildren.push(el);
    }
  },
  head: { appendChild() {} },
  querySelector(sel) {
    const m = /^style\[data-plugin-css="([^"]+)"\]$/.exec(sel);
    if (m) return styleTags.find((el) => el.dataset.pluginCss === m[1]) ?? null;
    return null;
  },
  addEventListener() {}
};

/** 每次 overrideTokens 的 disposer 被调用时记录 source（dispose 幂等/替换顺序断言）。 */
const disposed = [];

const fakeTheme = {
  getTheme() {
    return { themes: defs, active: { colorScheme: 'light' } };
  },
  setTheme(id) {
    setThemeCalls.push(id);
  },
  overrideTokens(source, tokens) {
    layerCalls.push({ source, count: Object.keys(tokens).length, tokens });
    return () => {
      disposed.push(source);
    };
  }
};

let effects = {};
const fakeCtx = {
  theme: fakeTheme,
  locale: { register() {} },
  slots: {
    inject(slot, fn) {
      this.slot = { slot, fn };
    },
    register(config, component) {
      this.registered = { config, component };
      return config;
    }
  },
  on(event, fn) {
    themeListeners.push({ event, fn });
  },
  effect(fn, label) {
    effects[label] = fn;
  }
};

const windowShim = {
  __ModuleLoader__: {
    load(entry) {
      registered.bundle = entry;
    }
  }
};
const context = vm.createContext({
  window: windowShim,
  document: fakeDocument,
  fetch: (url, opts) => fetchImpl(url, opts),
  console,
  setTimeout,
  clearTimeout,
  matchMedia: () => ({ matches: false })
});
vm.runInContext(source, context, { filename: bundlePath });

assert.ok(registered.bundle, 'bundle 注册');
const mod = registered.bundle.factory((id) => {
  if (id === 'react') {
    return new Proxy({}, { get: () => () => {} });
  }
  if (id === '@deepseek-ai/dsh-client-runtime/client') {
    return { defineStore: defineStoreShim };
  }
  throw new Error(`意外 require: ${id}`);
});
assert.equal(typeof mod.apply, 'function');
assert.deepEqual(mod.inject, ['slots', 'locale', 'theme']); // 跨 vm realm，用结构比较

// apply 前注入 __DSH_SKIN_BOOT__ 引导数据（模拟 Host tapIndex）
context.window.__DSH_SKIN_BOOT__ = {
  prefs: { family: 'amber', scheme: 'dark', accent: '#ff5722', wallpaper: { kind: 'url', value: 'https://x/y.png', fit: 'cover', opacity: 0.35, fog: 'auto' } },
  wallpaperUrl: 'https://x/y.png'
};

// 场景 A：PUT 成功回显，GET（校准）503 —— 校准失败不影响后续断言
fetchImpl = async (url, opts) => {
  fetchLog.push(opts?.method ?? 'GET');
  if (opts?.method === 'PUT') return echoPrefs(JSON.parse(opts.body));
  return { ok: false, status: 503, json: async () => null };
};

mod.apply(fakeCtx);

// 引导时：家族层 + 强调色层 + 壁纸层 一次应用，setTheme(dark)
const sources = layerCalls.map((l) => l.source);
assert.ok(sources.includes('skin-pack:family'), '家族层已应用');
assert.ok(sources.includes('skin-pack:accent'), '强调色层已应用');
assert.ok(sources.includes('skin-pack:wallpaper'), '壁纸层已应用');
assert.ok(setThemeCalls.includes('dark'), '配色模式已按偏好设置');
const famLayer = layerCalls.find((l) => l.source === 'skin-pack:family');
assert.equal(famLayer.count, 89, '家族层 89 token');
assert.equal(wallpaperDiv.style.display, 'block', '壁纸 DOM 层已显示');
assert.ok(wallpaperDiv.style.backgroundImage.includes('https://x/y.png'), '壁纸 URL 已写入 DOM');
assert.equal(styleTags.length, 1, '样式标签注入一次');

// 设置面板已注册进 settings.general.item 槽（inject 回调由槽系统延迟调用）
assert.equal(fakeCtx.slots.slot.slot, 'settings.general.item');
fakeCtx.slots.slot.fn(); // 触发 register
const slotConfig = fakeCtx.slots.registered.config;
assert.equal(slotConfig.id, 'skin-pack');

// P0-1：store 必须是 DefineStore 句柄（含 create()）；模拟 slots 渲染绑定
assert.equal(typeof slotConfig.store.create, 'function', 'store 句柄含 create()（运行时 resolveStore 契约）');
const instance = slotConfig.store.create();
assert.equal(typeof instance.actions.apply, 'function', '实例含 actions');
const injected = slotConfig.inject(instance.actions); // 绑定即推送当前态
const api = injected.api;
assert.equal(typeof api.setAccent, 'function');
assert.equal(typeof api.setScheme, 'function');
assert.equal(typeof api.setWallpaper, 'function');
assert.equal(typeof api.upload, 'function');
let snap = instance.getSnapshot();
assert.equal(snap.prefs.family, 'amber', '绑定即推送：store 初始为引导值');
assert.equal(snap.prefs.accent, '#ff5722');
assert.equal(snap.wallpaperUrl, 'https://x/y.png');

// 真实去重路径：commit() 内 乐观应用 → PUT 返回后再次应用，同签名不重建
const before = layerCalls.length;
api.setAccent('#ff5722'); // 与引导值相同 → 签名未变
assert.equal(layerCalls.length, before, '同值 setAccent：签名去重，不重建覆盖层');
api.setAccent('#00ff00'); // 新值 → 强调色层替换（同 source）
assert.equal(layerCalls.length, before + 1, '新值 setAccent：强调色层替换');
assert.equal(layerCalls[layerCalls.length - 1].source, 'skin-pack:accent');
snap = instance.getSnapshot();
assert.equal(snap.prefs.accent, '#00ff00', '乐观更新已推入 store');
// 壁纸 opacity 0 → 层移除（dispose 路径，不新增 overrideTokens 调用）
const wpCalls = layerCalls.length;
api.setWallpaper({ opacity: 0 });
assert.equal(layerCalls.length, wpCalls, 'opacity 0：壁纸层走 dispose 而非重建');
// 改回 opacity → 壁纸层重新应用
api.setWallpaper({ opacity: 0.5 });
assert.equal(layerCalls[layerCalls.length - 1].source, 'skin-pack:wallpaper');

// P2-1：fog:none 走 FAMILIES 取家族底色（amber 浅 #faf6ee / 深 #1c1813，a=1-0.5=0.5）
api.setWallpaper({ fog: 'none' });
const fogLayer = layerCalls[layerCalls.length - 1];
assert.equal(fogLayer.source, 'skin-pack:wallpaper');
assert.equal(fogLayer.tokens['--dsw-alias-bg-base'].light, 'rgba(250, 246, 238, 0.5)', 'fog:none 浅色取家族 bg');
assert.equal(fogLayer.tokens['--dsw-alias-bg-base'].dark, 'rgba(28, 24, 19, 0.5)', 'fog:none 深色取家族 bg');

// P0-2：scheme 分叉同步 —— theme/change 监听器
const changeListener = themeListeners.find((l) => l.event === 'theme/change');
assert.ok(changeListener, '已注册 theme/change 监听器');
const putsBefore = fetchLog.filter((m) => m === 'PUT').length;
changeListener.fn({ preference: 'dark' }); // 与当前 scheme 相同 → 零操作
assert.equal(fetchLog.filter((m) => m === 'PUT').length, putsBefore, '同值 preference：不触发 PUT');
changeListener.fn({ preference: 'light' }); // 分叉 → 收敛并持久化一次
await tick();
assert.equal(fetchLog.filter((m) => m === 'PUT').length, putsBefore + 1, '分叉 preference：一次 PUT');
snap = instance.getSnapshot();
assert.equal(snap.prefs.scheme, 'light', 'prefs.scheme 已同步');
changeListener.fn({ preference: 'light' });
assert.equal(fetchLog.filter((m) => m === 'PUT').length, putsBefore + 1, '收敛后同值：不再 PUT');
changeListener.fn({ preference: 'aurora-dark' }); // 第三方注册主题 id → 不落库
assert.equal(fetchLog.filter((m) => m === 'PUT').length, putsBefore + 1, '第三方主题 id：忽略');
assert.equal(instance.getSnapshot().prefs.scheme, 'light', '第三方 id 不改 scheme');

// P1-1：PUT 失败 → GET 服务端真值 → 真实回滚 + error 提示
const serverTruth = { family: 'aurora', scheme: 'light', accent: '', wallpaper: { kind: 'none', value: '', fit: 'cover', opacity: 0.35, fog: 'auto' } };
fetchImpl = async (url, opts) => {
  fetchLog.push(opts?.method ?? 'GET');
  if (opts?.method === 'PUT') return { ok: false, status: 503, json: async () => null };
  return { ok: true, status: 200, json: async () => ({ ok: true, prefs: serverTruth, wallpaperUrl: null }) };
};
api.setFamily('mono'); // 乐观 mono → PUT 503 → 回滚
await tick();
snap = instance.getSnapshot();
assert.equal(snap.prefs.family, 'aurora', '回滚到服务端真值（family）');
assert.equal(snap.prefs.scheme, 'light', '回滚恢复 scheme');
assert.equal(snap.error, 'error.persist', '显示保存失败提示');
assert.equal(setThemeCalls[setThemeCalls.length - 1], 'light', '回滚后 setTheme 恢复服务端配色');
const famLayers = layerCalls.filter((l) => l.source === 'skin-pack:family');
assert.equal(famLayers[famLayers.length - 1].tokens['--dsw-alias-bg-base'].light, '#f6f7fb', '家族层回滚为 aurora 底色');

// P1（竞态）：乱序回包 —— 旧提交的响应不得覆盖新提交
const queue = [];
fetchImpl = async (url, opts) => {
  fetchLog.push(opts?.method ?? 'GET');
  if (opts?.method === 'PUT') {
    return new Promise((resolve) => queue.push({ body: JSON.parse(opts.body), resolve }));
  }
  return { ok: false, status: 503, json: async () => null };
};
api.setAccent('#111111'); // seq 1
api.setAccent('#222222'); // seq 2
assert.equal(queue.length, 2, '两次提交均已发出');
queue[1].resolve(echoPrefs(queue[1].body)); // 先回最新提交
await tick();
assert.equal(instance.getSnapshot().prefs.accent, '#222222', '最新提交生效');
queue[0].resolve(echoPrefs(queue[0].body)); // 旧提交晚到 → 必须被忽略
await tick();
assert.equal(instance.getSnapshot().prefs.accent, '#222222', '旧回包不覆盖新提交（commitSeq 守卫）');

// 清理 effect：移除全部覆盖层（disposer 无抛错）、壁纸 DOM 与样式标签
const cleanup = effects['skin-pack: cleanup']();
assert.equal(typeof cleanup, 'function');
cleanup();
assert.equal(wallpaperDiv.removed, true, '卸载时移除壁纸 DOM');
assert.equal(styleTags.length, 0, '卸载时移除样式标签');

// 健壮性：二次挂载（HMR 场景）+ 脏引导数据 → 客户端本地净化兜底
// （__DSH_SKIN_BOOT__ 可能来自陈旧版本/手工篡改：非法 family/scheme/accent
//   /fit/opacity/fog 必须在进入覆盖层与 setTheme 之前回落默认）
context.window.__DSH_SKIN_BOOT__ = {
  prefs: {
    family: 'hacker',
    scheme: 'weird',
    accent: 'zzz',
    wallpaper: { kind: 'url', value: 'https://x/y.png', fit: 'bogus', opacity: 99, fog: 'nope' }
  },
  wallpaperUrl: 'https://x/y.png'
};
const layerBefore2 = layerCalls.length;
mod.apply(fakeCtx);
const famLayers2 = layerCalls.filter((l) => l.source === 'skin-pack:family');
assert.equal(
  famLayers2[famLayers2.length - 1].tokens['--dsw-alias-bg-base'].light,
  '#f6f7fb',
  '脏 family 本地回落 aurora（浅色底色）'
);
assert.equal(setThemeCalls[setThemeCalls.length - 1], 'system', '脏 scheme 本地回落 system');
assert.ok(
  !layerCalls.slice(layerBefore2).some((l) => l.source === 'skin-pack:accent'),
  '脏 accent 回落空串 → 无强调色层'
);
assert.equal(wallpaperDiv.className, 'dsh-skin-wallpaper-cover', '脏 fit 本地回落 cover');
assert.equal(wallpaperDiv.style.display, 'block', '脏 opacity clamp 后壁纸仍显示');
assert.ok(wallpaperDiv.style.backgroundImage.includes('https://x/y.png'), '合法 URL 写入 DOM');

/* ── 场景 E：三层同 source 替换 / dispose 幂等 / 多动作序列签名去重 ── */
layerCalls.length = 0;
disposed.length = 0;
context.window.__DSH_SKIN_BOOT__ = {
  prefs: {
    family: 'mono',
    scheme: 'dark',
    accent: '',
    wallpaper: { kind: 'none', value: '', fit: 'cover', opacity: 0.35, fog: 'auto' }
  },
  wallpaperUrl: null
};
fetchImpl = async (url, opts) => {
  fetchLog.push(opts?.method ?? 'GET');
  if (opts?.method === 'PUT') return echoPrefs(JSON.parse(opts.body));
  if (opts?.method === 'POST') return { ok: true, status: 200, json: async () => ({ ok: true, url: '/skin-pack/wallpaper/gen.png' }) };
  return { ok: false, status: 503, json: async () => null };
};
mod.apply(fakeCtx);
// 重新绑定本实例的 store/actions（旧 api 属于前一个 apply 实例，状态不同）
fakeCtx.slots.slot.fn();
const slotCfg2 = fakeCtx.slots.registered.config;
const inst2 = slotCfg2.store.create();
const api2 = slotCfg2.inject(inst2.actions).api;
// boot：家族层(mono)一次；accent='' 与 kind:'none' 无层
assert.equal(layerCalls.length, 1, 'boot 只应用家族层');
assert.equal(layerCalls[0].source, 'skin-pack:family');

let calls = layerCalls.length;
api2.setFamily('aurora'); // 同 source 替换：恰好一次 overrideTokens
await tick();
assert.equal(layerCalls.length, calls + 1, '家族同 source 替换恰一次调用');
assert.equal(layerCalls[calls].source, 'skin-pack:family');
assert.ok(!disposed.includes('skin-pack:family'), '替换不先调旧 disposer（P2-8：单次 publish 无空窗）');

// 强调色：新值建层 → 同值去重 → 清空走 dispose（幂等）→ 再建层
calls = layerCalls.length;
api2.setAccent('#123456');
await tick();
assert.equal(layerCalls.length, calls + 1, 'accent 新值建层');
assert.equal(layerCalls[calls].source, 'skin-pack:accent');
api2.setAccent('#123456');
await tick();
assert.equal(layerCalls.length, calls + 1, 'accent 同值：签名去重零重建');
api2.setAccent('');
await tick();
assert.equal(layerCalls.length, calls + 1, 'accent 清空：dispose 而非重建');
assert.ok(disposed.includes('skin-pack:accent'), 'accent disposer 被调用');
api2.setAccent('');
await tick();
assert.equal(layerCalls.length, calls + 1, 'accent 重复清空：dispose 幂等（不重复调用、不崩）');
api2.setAccent('#abcdef');
await tick();
assert.equal(layerCalls.length, calls + 2, 'accent 再建层');
assert.equal(layerCalls[layerCalls.length - 1].source, 'skin-pack:accent');

// 壁纸：建层 → fit 变化重建 → kind none 走 dispose → 恢复
calls = layerCalls.length;
api2.setWallpaper({ kind: 'url', value: 'https://x/y.png', fit: 'cover', opacity: 0.5, fog: 'auto' });
await tick();
assert.equal(layerCalls.length, calls + 1, '壁纸层建层');
assert.equal(layerCalls[calls].source, 'skin-pack:wallpaper');
assert.equal(wallpaperDiv.style.display, 'block', '壁纸 DOM 显示');
assert.ok(wallpaperDiv.style.backgroundImage.includes('https://x/y.png'), '壁纸 URL 写入 DOM');
assert.equal(wallpaperDiv.className, 'dsh-skin-wallpaper-cover', 'fit cover 类名');
api2.setWallpaper({ fit: 'contain' });
await tick();
assert.equal(layerCalls.length, calls + 2, 'fit 变化重建壁纸层（签名含 fit）');
assert.equal(wallpaperDiv.className, 'dsh-skin-wallpaper-contain', 'fit contain 类名');
api2.setWallpaper({ fit: 'stretch' });
await tick();
assert.equal(wallpaperDiv.className, 'dsh-skin-wallpaper-stretch', 'fit stretch 类名');
api2.setWallpaper({ kind: 'none' });
await tick();
assert.equal(layerCalls.length, calls + 3, 'kind none：壁纸层 dispose 不重建');
assert.ok(disposed.includes('skin-pack:wallpaper'), '壁纸 disposer 被调用');
assert.equal(wallpaperDiv.style.display, 'none', 'kind none：DOM 层隐藏');
api2.setWallpaper({ kind: 'url', value: 'https://x/y.png', fit: 'contain', opacity: 0.5, fog: 'auto' });
await tick();
assert.equal(layerCalls.length, calls + 4, '壁纸层恢复');
assert.equal(wallpaperDiv.style.display, 'block', '壁纸 DOM 重新显示');

// 多动作序列：family 变更会同时重建壁纸层（壁纸签名含 family —— fog:none 依赖
// 家族底色，见 REVIEW §2.2），因此本例 = 家族层(1) + 壁纸层(2：family 分量 + fog
// 分量) + 强调色层(1) = 4 次，每层每次变更恰好一次，无重入风暴
calls = layerCalls.length;
api2.setFamily('amber');
api2.setAccent('#fedcba');
api2.setWallpaper({ fog: 'none' });
await tick();
assert.equal(layerCalls.length, calls + 4, 'family+accent+wallpaper 多动作：4 次 = 家族1 + 壁纸2(family/fog) + 强调色1');
const lastFour = layerCalls.slice(-4).map((l) => l.source);
assert.deepEqual(lastFour, ['skin-pack:family', 'skin-pack:wallpaper', 'skin-pack:accent', 'skin-pack:wallpaper'], '变更序列与层一一对应');
assert.equal(lastFour.filter((s) => s === 'skin-pack:wallpaper').length, 2, 'family 变更触发壁纸层重建（签名含 family）');

// 壁纸 DOM：URL 含双引号 → background-image 内转义；javascript: → 消费侧白名单
api2.setWallpaper({ value: 'https://x/a"b.png' });
await tick();
assert.equal(
  wallpaperDiv.style.backgroundImage,
  'url("https://x/a\\"b.png")',
  'URL 内双引号被转义（background-image 不破）'
);
api2.setWallpaper({ value: 'javascript:alert(1)' });
await tick();
assert.equal(wallpaperDiv.style.display, 'none', 'javascript: 不进 CSS（消费侧白名单）');
assert.equal(wallpaperDiv.style.backgroundImage, '', '脏 URL 不写背景');
api2.setWallpaper({ value: 'https://x/y.png' });
await tick();

// 上传：不支持的类型在 fetch 前拒绝 → error.upload 且不改当前壁纸
const putCountBefore = fetchLog.filter((m) => m === 'PUT').length;
api2.upload({ name: 'evil.txt', type: '' });
await tick();
assert.equal(inst2.getSnapshot().error, 'error.upload', '不支持类型 → error.upload');
assert.equal(inst2.getSnapshot().prefs.wallpaper.kind, 'url', '上传失败不改当前壁纸来源');
assert.equal(inst2.getSnapshot().wallpaperUrl, 'https://x/y.png', '上传失败不改当前壁纸 URL');
assert.equal(fetchLog.filter((m) => m === 'PUT').length, putCountBefore, '上传失败不发 PUT');

// 上传：合法 png → kind=upload、URL 写入 DOM、PUT 持久化
calls = layerCalls.length;
api2.upload({ name: 'pic.png', type: 'image/png' });
await tick();
const snap2 = inst2.getSnapshot();
assert.equal(snap2.error, null, '上传成功后错误清除');
assert.equal(snap2.prefs.wallpaper.kind, 'upload', '上传后来源切为 upload');
assert.equal(snap2.prefs.wallpaper.value, 'gen.png', '上传后 value 为文件 id');
assert.equal(snap2.wallpaperUrl, '/skin-pack/wallpaper/gen.png', 'wallpaperUrl 为托管 URL');
assert.ok(fetchLog.filter((m) => m === 'PUT').length > putCountBefore, '上传成功发起 PUT 持久化');
assert.equal(wallpaperDiv.style.display, 'block', '上传壁纸 DOM 显示');
assert.ok(wallpaperDiv.style.backgroundImage.includes('/skin-pack/wallpaper/gen.png'), '上传壁纸 URL 写入 DOM');
assert.equal(layerCalls.length, calls + 1, '上传触发壁纸层更新');

// 动效 CSS：keyframes 齐全 + 过渡选择器正确（回归：曾写成重复 body 后代选择器导致永不命中）
{
  const skinCss = styleTags.map((s) => s.textContent).join('\n');
  assert.ok(skinCss.includes('@keyframes skin-kenburns'), '壁纸缓动 keyframes 注入');
  assert.ok(skinCss.includes('@keyframes skin-neon-drift'), '霓虹光斑 keyframes 注入');
  assert.ok(skinCss.includes('@keyframes skin-neon-scan'), '扫描线 keyframes 注入');
  assert.ok(skinCss.includes('#dsh-skin-neon'), '霓虹层样式注入');
  assert.ok(skinCss.includes('body[data-ds-skin-effects="on"] *{transition:'), '过渡规则挂在 body data 属性');
  assert.ok(!skinCss.includes('data-ds-skin-effects="on"] body['), '无重复 body 后代选择器（过渡必须可命中）');
}
// 动效：默认家族 aurora + effects 默认 → data 属性 on、无霓虹层
assert.equal(fakeDocument.body.dataset.dsSkinEffects, 'on', '动效总开关默认 on');
assert.ok(!fakeDocument.body.children.some((el) => el.id === 'dsh-skin-neon'), '非 cyberpunk 家族无霓虹层');
// cyberpunk 家族 → 霓虹氛围层挂载（乐观路径同步生效）
api2.setFamily('cyberpunk');
assert.ok(fakeDocument.body.children.some((el) => el.id === 'dsh-skin-neon'), 'cyberpunk 挂载霓虹氛围层');
// 关闭动效 → data 属性 off + 霓虹层移除
api2.setEffects({ enabled: false });
assert.equal(fakeDocument.body.dataset.dsSkinEffects, 'off', '动效关闭 → data 属性 off');
assert.ok(!fakeDocument.body.children.some((el) => el.id === 'dsh-skin-neon'), '动效关闭 → 霓虹层移除');
// 关闭霓虹氛围（动效开）→ 层移除；恢复
api2.setEffects({ enabled: true });
api2.setEffects({ neon: false });
assert.ok(!fakeDocument.body.children.some((el) => el.id === 'dsh-skin-neon'), '霓虹氛围关 → 层移除');
api2.setEffects({ neon: true });
api2.setFamily('aurora');

// dispose 幂等：卸载清理调用两次不抛、不残留
wallpaperDiv.removed = false;
const cleanup2 = effects['skin-pack: cleanup']();
cleanup2();
cleanup2();
assert.equal(wallpaperDiv.removed, true, '清理移除壁纸 DOM');
assert.equal(styleTags.length, 0, '清理移除样式标签');
assert.equal(fakeDocument.body.dataset.dsSkinEffects, void 0, '清理移除动效 data 属性');
console.log('✓ 客户端 bundle：三层同 source 替换（不先 dispose）/ dispose 幂等 / 多动作去重 / 壁纸 kind+fit 切换 / URL 引号转义 / javascript: 白名单 / 上传拒绝与成功 全部通过');

/* ── 6. 打包器约束：非 seed 外部 import 必须构建报错（临时构造用例后还原） ── */
{
  const clientSrc = join(ROOT, 'src', 'client.js');
  const backup = join(ROOT, 'tests', '.client.js.bak');
  copyFileSync(clientSrc, backup);
  try {
    writeFileSync(clientSrc, `${readFileSync(clientSrc, 'utf8')}\nimport { notReal } from 'not-a-seed-package';\n`);
    let threw = false;
    try {
      execFileSync(process.execPath, [join(ROOT, 'scripts', 'build-client.mjs')], { stdio: 'pipe' });
    } catch (error) {
      threw = true;
      const msg = String(error.stderr || error.message);
      assert.ok(
        msg.includes('不在 seed 白名单内'),
        `构建应报白名单错误，实际: ${msg.slice(0, 200)}`
      );
    }
    assert.ok(threw, '非 seed 外部 import 必须让构建失败（外部依赖必须打进 bundle）');
  } finally {
    copyFileSync(backup, clientSrc);
    rmSync(backup, { force: true });
  }
  // 还原后重建 + 冒烟，保证 dist 与 src 一致
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'build-client.mjs'), '--check'], { stdio: 'pipe' });
  console.log('✓ 打包器约束：非 seed 外部 import 构建报错（临时用例已还原，dist 已重建）');
}

console.log(`✓ 客户端 bundle：store 契约/scheme 同步/回滚/竞态/fog:none/去重/dispose/清理/脏引导净化 全部通过（overrideTokens 共调用 ${layerCalls.length} 次）`);
console.log('\n全部验证通过 ✅');
