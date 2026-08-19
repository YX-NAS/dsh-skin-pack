# dsh-skin-pack 最终实施方案（增量完善版）

> 版本：0.2 ｜ 状态：**已实施（含子agent 2 审核修复，见 [docs/REVIEW.md](./REVIEW.md)）** ｜ 配套：[docs/DESIGN.md](./DESIGN.md)（原始设计，保留不覆盖）
> 本方案基于对现有 `src/` 全量通读 + 对 rc.7 运行时源码级核验（`~/dsh/profiles/node_modules/@deepseek-ai/*`、`/plugins/*/client.js` 实测 bundle、`http://127.0.0.1:3080` 实测 index）。
> 原则：**只修正、不重构** —— 保持现有「overrideTokens 三层覆盖 + Host 自有路由 + tapIndex 引导」机制，只补齐缺口。
> 实施注记：P0-1/P0-2/P1-1/P1-2 已按本节方案落地；审核另补 4 项 P1（乱序回包守卫、错误文案翻译、家族名 i18n、上传魔数校验+nosniff）与若干 P2（详见 REVIEW §3）。

---

## 0. 现状核验结论（先讲清楚"现在到底能不能跑"）

离线验证全绿（`npm run verify`：构建冒烟 + 调色板 89 token + Host 纯函数 + 客户端 apply 垫片）。
但对照真实运行时逐项核验后发现 **1 个 P0 渲染崩溃缺陷 + 1 个 P0 功能分叉缺陷** 在离线测试里测不到（测试用的是自写垫片，未走真实渲染器契约）：

| # | 结论 | 依据（实测） |
|---|---|---|
| A | `ctx.slots.register` 的 `store` 必须是 **DefineStore handle**（带 `create()`），本仓库自制 `createStore` 没有 `create()` → 设置面板渲染即崩 | `dsh-client-runtime/lib/client.js` `resolveStore()`: `handle.create()`；`ui-theme` 用 `defineStore({init, actions})` |
| B | `skin-pack.scheme` 与 `ui-theme.preference` 双份存储；用户在**内置外观面板**改配色后，下次加载被本插件陈旧的 `scheme` 覆盖回去 | ui-theme preference 是独立命名空间；client 启动无条件 `setTheme(prefs.scheme)` |
| C | `commit()` 失败路径只置 error 不真回滚，且文案 `error.persist` = "已回滚" 是假的 | client.js `commit().catch` 仅 `set({error})` |
| D | `accent` 只截长不校验 hex；脏值可写进 `settings.yaml`，覆盖层输出非法 CSS | `normalizePrefs` 对 accent 无格式校验 |
| E | `fog:none` 期望用"家族自身底色"，但家族从未 `register`，`theme.getTheme().themes` 里查不到 `aurora-light` → 静默回落成与 `auto` 相同的常量色 | `client.js applyLayers` 的 `resolveSchemeColor` |
| F | `buildBootScript` 的 `parseThemeId` 分支是死代码：ui-theme preference 的 schema 只允许 `light/dark/system`，第三方主题 id 根本不可能出现 | `dsh-client-ui-theme/lib/index.js` `ThemeSettingsSchema` |
| G | 三层覆盖（family/accent/wallpaper）经 `overrideTokens` 的三个不同 source 在**静态 bundle 安装路径下真实共存**（无 source 钉死）—— 这是好消息，但需在真机核验 | `guardedTheme` 的 source 钉死只发生在 `dsh-cordis-client-runner` 的动态包路径；bundle 安装走 shell 直连 |

其余机制全部核验通过：`webServer.register/tapIndex`、`settings.update`、`slots.inject/register`（list 槽位 `id`/`order` 语义）、`locale.register`、`theme.setTheme/getTheme/overrideTokens` 语义、89 个 token 名与 `design-platform.css` 一一对应、Host 端 schema 构造/校验、上传安全（防穿越 + 白名单 + 大小上限）。

---

## 1. 功能规格（用户可见行为，逐条）

安装（`dsh plugin --profile web add "file:…"` + 重启）后，在 **设置 → 通用 → 皮肤**（外观行之后）出现皮肤面板：

1. **主题家族**：极光 / 琥珀 / 墨玉 三选一（品牌色块 + 名称），切换即时生效，覆盖全部 89 个语义 token。
2. **配色模式**：浅色 / 深色 / 跟随系统 三选一。
   - 在本面板切换 → 立即生效，且**写入 ui-theme preference**（与内置外观面板一致）。
   - 在内置外观面板切换 → **本面板同步选中态**，重启后不再被覆盖（修正 B）。
   - OS 配色变化（跟随系统）→ 双值覆盖层自动跟随，无需干预。
3. **强调色**：8 个预设（含"家族默认"）+ 自定义取色器；暗色自动提亮保可读；清空 = 回到家族默认。
4. **壁纸**：无 / 图片链接 / 本地上传；填充方式 铺满·适应·拉伸；透出强度 0~90%（滑杆）；雾色 自动/浅色/深色/无。
   - `无` 或 `透出强度 0` → 移除壁纸覆盖层与 DOM 层。
   - `雾:无` → 用**当前家族对应配色的底色**做透出基色（修正 E）。
   - 设置面板本身始终不透明可读。
5. **持久化**：所有改动即点即存（乐观应用 → PUT），重启自动恢复（`$DSH_HOME/settings.yaml` 的 `skin-pack` 分节）；壁纸文件落 `$DSH_HOME/skin-pack/wallpapers/`。
6. **无闪白**：重启后首帧即皮肤（Host tapIndex 注入 `__DSH_SKIN_BOOT__`，浏览器半同步应用）。
7. **失败可见性**：保存失败 → 界面显示错误并**真实回滚**到服务端值（修正 C）；上传失败 → 显示"上传失败"且不改变当前壁纸。
8. **卸载**：移除覆盖层/壁纸 DOM/设置面板，恢复默认主题；壁纸文件留在磁盘（README 已说明手动清理）。

---

## 2. 架构与数据流（保持现有机制，仅修正）

```
┌──────────────────────── dsh web 进程 ────────────────────────┐
│ Host (src/host.js)                                            │
│  ├─ settings.register('skin-pack', Schema)      [owner scope] │
│  ├─ webServer.register('/skin-pack/*')                        │
│  │    GET/PUT /prefs ── normalizePrefs(净化) ⇄ settings.update │
│  │    POST /wallpaper ── 白名单+上限 → wallpapers/<id>          │
│  │    GET  /wallpaper/<id> ── id 白名单 + isFile 防穿越          │
│  └─ tapIndex ── 内联 __DSH_SKIN_BOOT__（prefs + 壁纸URL）       │
└──────────────────────────────────────────────────────────────┘
        ▲ 同源 fetch（不经 api-proxy）
┌──────────────────────── 浏览器页面 ──────────────────────────┐
│ Client (src/client.js → dist/client.js)                       │
│  ├─ 读 __DSH_SKIN_BOOT__ → 立即应用三层 + 壁纸 DOM（无闪白）    │
│  ├─ ctx.theme.overrideTokens：family(89) / accent / wallpaper  │
│  │    每层 {light,dark}，三个独立 source，签名去重              │
│  ├─ ctx.theme.setTheme(prefs.scheme)                          │
│  ├─ ctx.on('theme/change') → scheme 分叉同步（修正 B）          │
│  ├─ 异步 GET /prefs 校准（引导数据可能过期）                    │
│  ├─ ctx.slots.inject('settings.general.item') → 皮肤卡片       │
│  │    store = defineStore({init, actions})（修正 A）            │
│  └─ ctx.locale.register('settings.skin', {zh,en})             │
└──────────────────────────────────────────────────────────────┘
```

**一次设置变更的数据流（修正后）**：
1. 用户在皮肤卡片操作 → `api.setXxx` → `commit(nextPrefs)`；
2. 乐观本地生效：`applyLayers`（签名去重）+ `syncWallpaper` DOM + `bound.apply(nextPrefs, url)` 刷 store；
3. `PUT /skin-pack/prefs` → Host `normalizePrefs` → `settings.update` → 落盘；
4. 成功：返回规范化 prefs → 再 `applyLayers`（签名相同零重建）→ `bound.apply` 对齐；
5. 失败：**GET /prefs 取服务端真值 → 恢复 prefs/scheme/壁纸**（回滚），显示 `error.persist`（修正 C）；
6. `setScheme` 额外触发 `theme/change` → 同步监听器确认 ui-theme preference 与 `prefs.scheme` 一致（无分叉则零操作）。

**关键不变式**：
- `skin-pack.scheme` 恒等于 `ui-theme.preference`（由第 6 步监听器闭环，修正 B）；
- 覆盖层只在输入签名变化时重建（防 `theme/change` 重入风暴，保持现状）；
- 浏览器侧所有持久化只经 `/skin-pack/*` 路由（settings 白名单绕行方案不变）。

---

## 3. 缺口清单（按优先级）

### P0 —— 功能主路径缺陷（必须修，否则"完整可用"不成立）

**P0-1 设置面板 store 句柄不符合运行时契约（渲染崩溃）**
- 缺陷：`client.js` 自研 `createStore` 返回 `{getSnapshot, subscribe, set}`，而设置行渲染器要求 **DefineStore handle**（`resolveStore()` 会调 `handle.create()`）。面板打开即抛 `handle.create is not a function`，条目被渲染器标记失败/abdicate —— 皮肤面板根本显示不出来。离线测试用 `fakeCtx` 直读 `config.store`，走不到渲染器，所以全绿。
- 修正方案：改用 `@deepseek-ai/dsh-client-runtime` 的 `defineStore`（**已是 peerDependency + `dsh.client.inject` 依赖，不新增依赖**）：
  - `const store = defineStore({ init: () => ({ prefs, wallpaperUrl, loaded, error }), actions: { apply(d, prefs, wallpaperUrl){…}, setError(d, key){…} } })`；
  - `inject: (actions) => { bound = actions; bound.apply(prefs, wallpaperUrl); return { api } }`（绑定即推送当前态，参照 ui-theme `injected` 的 `sync(theme.getTheme())` 写法）；
  - `commit` 内改走 `bound?.apply / bound?.setError`；组件 `useStore((s)=>s.prefs)` 保持不动；
  - `scripts/build-client.mjs` 的 `SEED_MODULES` 白名单加入 `@deepseek-ai/dsh-client-runtime`（运行时经 graph row 解析，已在 boot 图内）。
- 验证：新增单测断言 `typeof store.create === 'function'`；真机打开设置面板无渲染错误。

**P0-2 scheme 与 ui-theme preference 分叉（内置外观面板被覆盖）**
- 缺陷：`skin-pack.scheme` 与 `ui-theme.preference` 双份持久化。内置外观面板改配色只动后者；下次加载本插件 `setTheme(陈旧的 scheme)` 把用户选择覆盖回去。
- 修正方案：`ctx.on('theme/change', (snap) => { if (snap.preference !== prefs.scheme) { prefs.scheme = snap.preference; bound?.apply(...); putPrefs(prefs) } })`。
  - 防环：`setTheme` 同值早退（`if (this.preference === id) return`）；本插件 `setScheme` 已双写 → 监听器看到相等 → 零操作；`overrideTokens` 触发的 theme/change 里 `snap.preference` 不变 → 零操作；OS 配色翻转（system）`snap.preference` 仍为 `'system'` → 零操作。监听器只在**真正分叉**时写一次。
- 验证：新增 vm 测试模拟"外部把 preference 改成 dark"→ 断言触发一次 PUT 且 prefs.scheme 同步；真机在外观面板切深色后刷新仍为深色。

### P1 —— 健壮性/一致性缺陷

**P1-1 保存失败不真正回滚（文案造假）**
- 缺陷：`commit().catch` 只 `set({error})`，prefs/壁纸/配色全部停留在乐观值，`error.persist`（"保存失败，已回滚"）与事实不符；`api.upload` 失败后 `wallpaperUrl` 已改但 prefs 未落盘，刷新后回跳旧壁纸。
- 修正方案：catch 分支改为 **GET /prefs 取服务端真值 → 恢复 prefs、wallpaperUrl、`setTheme(server.scheme)`、重应用三层与壁纸 DOM → 置 error**。若 GET 也失败（路由不可用），至少恢复本地快照（commit 前缓存 prevPrefs）。
- 验证：vm 测试让 PUT 返回 503 → 断言错误显示 + prefs 恢复引导值；真机用只读 settings.yaml 模拟。

**P1-2 accent 未做 hex 格式校验**
- 缺陷：`normalizePrefs` 对 accent 仅 `slice(0,32)`；脏值（手工编辑 settings.yaml 或非 UI 通道）进入后，`accentOverrideTokens` 输出非法 CSS 值（parseColor 失败原样透传），品牌色静默失效。
- 修正方案：`normalizePrefs` 对 `accent` 增加 `^#[0-9a-f]{6}$`（或空串）校验，不合法一律回落 `''`（家族默认）；客户端 UI 的取色器天然只产出合法 hex，无 UI 改动。
- 验证：单测断言 `normalizePrefs({accent:'zzz'}).accent === ''`、`normalizePrefs({accent:'#12ab34'}).accent === '#12ab34'`。

### P2 —— 优化/清理/文档

| # | 项目 | 现状 → 修正 |
|---|---|---|
| P2-1 | `fog:none` 家族底色不生效 | `applyLayers` 的 `resolveSchemeColor` 依赖 `theme.getTheme().themes`（查不到未注册的 `aurora-light`）→ 改为直接读 `FAMILIES[prefs.family][scheme].bg`（client 本就打包 palettes.js，确定且去依赖）；同步修正 verify.mjs 的 fakeTheme 对齐（当前 fake 注册了家族定义，给了假绿灯） |
| P2-2 | `buildBootScript` 的 `parseThemeId` 死代码 + DESIGN 文档过时 | ui-theme preference schema 只允许 light/dark/system，第三方 id 误判不可能发生 → 删 `parseThemeId` 分支，引导脚本只保留 payload + 与 ui-theme 相同的暗色推导（保持"晚者生效"冗余无害亦可，但注释与 DESIGN §6.3/§11 需纠偏）；`parseThemeId` 若不再被引用则从 constants 移除并同步 verify 断言 |
| P2-3 | Host 侧 HMR/重复挂载防御 | `settings.register` 与 `webServer.register` 重复调用会抛错（`"already registered"`）→ apply 前 `try/catch` 或 `WeakSet` 幂等守卫（Host 目前无热重载路径，属防御性） |
| P2-4 | 壁纸 DOM 创建的 body 守卫 | `wallpaperEl()` 在 `document.body` 为空时 `appendChild` 抛错 → 加 `if (!document.body) { 挂 DOMContentLoaded 一次性重试 }`（module 脚本延迟执行，实际不会触发，防御性） |
| P2-5 | 上传后 PUT 失败的中间态 | 归入 P1-1 回滚修复覆盖；另建议上传成功但 PUT 失败时把新文件 id 回退（可选：失败即删孤儿文件） |
| P2-6 | 多 tab / 并发写冲突 | 现状 last-write-wins 可接受；`settings.update` 支持 `expectedRevision`，文档说明为后续可选增强，本期不做 |
| P2-7 | `readBody` 超限 reject 后 handler 再 `sendError` 的二次异常 | 超限时 `req.destroy()` 后写响应可能再抛 → catch 分支对已销毁 socket 静默（`res.writableEnded` 判断或 try 包裹） |
| P2-8 | `applyLayers` 层替换时旧 disposer 先行调用造成双 publish | 替换顺序改为：先 `overrideTokens`（同 source 直接换层）再丢弃旧 disposer 引用（`overrideTokens` 内部 `overrides.set` 即替换）；或保持现状（两次同步 theme/change 无监听者，无害）—— 选保持现状 + 注释说明 |
| P2-9 | store `loaded` 字段未被 UI 使用 | 保留（校准完成标记，未来可做加载态）或删除 —— 删除并同步组件，二选一，本期建议保留 |
| P2-10 | UI 无"恢复默认" | 可选 P2：一键将 prefs 重置为 `DEFAULT_PREFS`（复用 commit），非必须 |
| P2-11 | 测试补强 | verify.mjs 新增：store 句柄 `create()` 断言、scheme 分叉同步、PUT 失败回滚、accent 校验、`fog:none` 走 FAMILIES 取色；并加一条"同一 source 重调替换、异 source 共存"的语义断言 |

---

## 4. 边界与异常处理设计

| 场景 | 设计 |
|---|---|
| **上传失败**（415 类型不符 / 413 超限 / 网络断） | 客户端 catch → `error.upload`，不改 prefs/壁纸 DOM；文件选择器 reset 以便重选 |
| **上传成功但 PUT 失败** | 走 P1-1 回滚：GET 取服务端值，壁纸回退到旧来源；错误提示 `error.persist` |
| **prefs 冲突（多 tab 同时写 / settings.yaml 被手工改）** | last-write-wins；`normalizePrefs` 兜底所有字段；可选 `expectedRevision` 为后续增强（P2-6） |
| **scheme 与 ui-theme preference 分叉** | P0-2 的 theme/change 监听闭环：分叉 → 一次 PUT 收敛；`system` 语义两侧等价，永不误写 |
| **HMR 重跑（client）** | 已核验安全：`slots.register` 自挂 fiber 清理、`locale.register` 经 effect 清理、覆盖层经 effect 清理、`injectStyles`/壁纸 DOM 幂等；仅剩 `__DSH_SKIN_BOOT__` 陈旧（GET 校准兜底）—— 无需改动，文档注明 |
| **Host 侧重复挂载** | P2-3 幂等守卫（防御性） |
| **settings 服务不可用（Host 注入缺失）** | 路由仍注册，读写回落默认值；`sendError 503`；浏览器显示 `error.persist` 并保持默认 |
| **壁纸文件被删 / id 失效** | GET 404 → 壁纸层空图；刷新后引导 URL 不变但请求 404 —— 可选增强：GET /prefs 时校验文件存在并回落 `kind:'none'`（P2-5 关联，本期仅文档） |
| **非法 accent / 越界 opacity / 未知 family** | `normalizePrefs` 全字段净化（opacity 已 clamp；accent 加 hex 校验 P1-2；family/scheme/fit/fog 白名单已有） |
| **上传路径穿越 / 恶意 content-type / 超大 body** | 已具备：id 白名单 + `basename` + `isFile()` 校验 + content-type 白名单 + 10MB 上限 + 64KB prefs 上限；`</script>` 注入经 `<` 转义（`replaceAll('<', '\\u003c')`） |
| **浏览器直连 / 非 index 首屏（如刷新子路由）** | 仍走 tapIndex 注入引导 + GET 校准，路径无关 |

---

## 5. 验收标准（可离线验证）

**自动（`npm run verify` 全绿，含新增断言）**：
- [ ] 构建冒烟：bundle id、`inject` 形状、无意外外部依赖；
- [ ] 调色板：6 定义 × 89 token 全覆盖、颜色可解析、`TOKEN_ROLES` 与 CSS 实测 89 名一一对应（无缺无多）；
- [ ] Host 纯函数：id 解析 / 路由子路径 / normalizePrefs 全字段净化（含 **accent hex 校验**、opacity clamp）/ buildBootScript 三种偏好；
- [ ] 客户端 apply 垫片：三层应用 + 签名去重 + dispose 路径 + **store 句柄含 `create()`** + **scheme 分叉同步（theme/change → 一次 PUT）** + **PUT 失败真实回滚** + 清理 effect；
- [ ] `dist/client.js` 与 `src/` 同步（build 后 git diff 为空）。

**手动（可选，有实例时）**：
- [ ] 打开 设置 → 通用 → 皮肤，面板正常渲染无控制台错误（P0-1 验收）；
- [ ] 内置外观面板切深色 → 皮肤面板选中态同步，刷新后仍深色（P0-2 验收）；
- [ ] 上传一张图片 → 壁纸生效；把 settings.yaml 置只读后改设置 → 显示"保存失败"且界面回滚（P1-1）；
- [ ] 重启恢复全部偏好；卸载后恢复默认主题、无残留覆盖层。

---

## 6. 阶段交付摘要

**方案要点**：保持现有「三层 overrideTokens + Host 自有路由 + tapIndex 引导」架构不动，只做五处代码修正（P0-1 store 换 `defineStore`、P0-2 theme/change 同步 scheme、P1-1 失败真回滚、P1-2 accent 校验、P2-1 fog:none 取家族底色）+ 一批防御/清理/文档项，全部基于已核验的 rc.7 运行时契约，**零新依赖、零网络能力、零机制变更**。

**P0 缺口清单（2 项）**：
1. 设置面板 store 句柄缺 `create()` → 用 `@deepseek-ai/dsh-client-runtime` 的 `defineStore`（依赖已在 peerDeps + inject，无新增）。
2. `skin-pack.scheme` 与 `ui-theme.preference` 分叉 → `theme/change` 监听闭环同步（防环设计已论证）。

**与现有代码无冲突确认**：全部修正落在 `src/client.js`（store 模式、commit 回滚、scheme 监听、resolveSchemeColor）、`src/shared/settings.js`（accent 校验）、`src/shared/constants.js` + `src/host.js`（parseThemeId 清理）、`scripts/build-client.mjs`（SEED_MODULES 加 runtime）、`tests/verify.mjs`（新断言）；`docs/DESIGN.md` 不覆盖，仅以本 PLAN 为准做增量；构建链/打包纪律/Host 路由/上传安全逻辑均保持原样。
