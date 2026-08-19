# DSH 皮肤插件（dsh-skin-pack）设计文档

> 版本：0.1 ｜ 目标平台：DeepSeek Harness Web（`dsh web`，默认 http://127.0.0.1:3080）
> 配套骨架：本仓库 `dsh-skin-pack/`（零依赖构建，`node scripts/build-client.mjs` 即可产出可安装产物）
>
> 本设计基于对 DSH rc.7 的源码级调研（本地 `~/dsh/profiles/node_modules/@deepseek-ai/*`），所有机制均有出处。

---

## 1. 目标与范围

### 1.1 一句话定位

一个**综合皮肤包**：注册多套主题家族（每套浅色/深色双模式）+ 强调色自定义 + 壁纸背景层，全部走 DSH 官方的 `--dsw-*` 设计 token 与 `ctx.theme`（ThemeRuntime）机制，不 hack 框架 DOM。

### 1.2 功能清单

| 能力 | 说明 | 机制 |
|---|---|---|
| 主题家族 | 3 套家族 × 浅/深双模式（极光/琥珀/墨玉），全 token 覆盖 | `ctx.theme.overrideTokens`（家族覆盖层，双值对） |
| 配色模式 | 浅色 / 深色 / 跟随系统，与内置 Appearance 面板一致 | `ctx.theme.setTheme('light'\|'dark'\|'system')` |
| 强调色 | 预设色板 + 自定义取色，暗色自动提亮保可读 | `overrideTokens` 强调色层 |
| 壁纸 | URL / 本地上传 / 无；铺满/适应/拉伸；透出强度 0~90%；雾色（浅白/深黑/自动/无） | 插件自有 DOM 层 + 背景系 token 半透明层 |
| 持久化 | 重启恢复，数据落 `$DSH_HOME/settings.yaml` | Host owner scope + 自有 HTTP 路由 |
| 无闪白 | 重启后首帧即皮肤 | `webServer.tapIndex` 预置引导脚本 |

### 1.3 非目标（v0.1）

- 不修改布局/交互（那是 UI 插件领域，超出「皮肤」）；如需圆角/字体/微交互等非 token 视觉，见 §10.4 扩展路线。
- 不做远程壁纸代理（URL 壁纸由浏览器直接 `background-image`，无 CORS 问题）；社区插件做远程抓取+TTL 缓存属可选增强。
- 不做多用户/多会话差异化（皮肤是全局偏好）。

---

## 2. 关键背景：DSH 插件与主题机制（调研结论）

### 2.1 Profile 与配置组合

- Profile 位于 `$DSH_HOME/profiles/<name>`（默认 `~/dsh/profiles`），是 pnpm 工作区。
- `package.json` 的 `dsh.profile.bundles` 是**有序组合层列表**（`apps/cli` 的 `plugin.js` reconcile 机制：声明 `dsh.bundle.patch` 的依赖自动入栈）。
- 组合树 = `dsh-base` → `dsh-web-app` → 其它 bundle patch → profile 的 `cordis.patch.yml` → home 级 `$DSH_HOME/cordis.patch.yml` → `--patch` 覆盖层（`profile-boot.js: composeProfile`）。
- 每个 patch 是**插件行数组**：`{ id, name(包名), config, inject, disabled }` + `insert` 追加列表。

**→ 皮肤插件作为 bundle**：`dsh plugin --profile web add <包>` 自动把包加入 `dsh.profile.bundles`，其 `cordis.patch.yml` 在下次启动自动应用 —— 用户**不需要手改任何配置文件**。

### 2.2 双半插件包与客户端模块系统

- Web 场景下插件包有两个入口：**Host 半**（`exports["."]`，Node 进程，可访问文件/网络/settings/webServer）与**浏览器半**（`exports["./client"]`，页面内，负责 UI/DOM）。
- `package.json` 声明 `dsh.client: { platform: "web", inject: [...], immediately: bool }`。
- `dsh-client-modules`（Node 半）扫描 Loader 条目里声明 `dsh.client` 的包，把 `{id, url, inject, immediately}` 图注入首页 `window.__DSH_BOOT__`，并服务 `/plugins/<id>/client.js`。
- 浏览器半产物必须是**单文件 CJS factory**：`window.__ModuleLoader__.load({ id, factory: (require) => {...} })`（shell bundle `staticModules` 提供 seed：react、react/jsx-runtime、react-dom、@deepseek-ai/cordis、ui-slots、ui-primitives 等；**其它依赖必须打进 bundle**）。
- 浏览器 `require("@deepseek-ai/x/client")` 解析到该包的图条目（`M6 = id.endsWith('/client') ? slice : id`）—— 跨包复用需把对方加进 `dsh.client.inject`。

**→ 皮肤插件行**：既是 Host 行（settings/路由），又是 `dsh.client` 行（浏览器 apply）。详见 §4。

### 2.3 主题系统（ui-theme，`@deepseek-ai/dsh-client-ui-theme`）

- **token 三层**：`--dsw-static-*`（静态色板，73 个，不随配色变）；`--dsw-alias-*`（语义别名，78 个，随浅/深配色变）；`--dsw-specific-*`（组件特定，11 个）。共 **162 个**（`design-platform.css` 实测量）。
- 浅色在 `body {}` 定义，深色在 `body[data-ds-dark-theme] {}` 定义；别名多数是 `var(--dsw-static-*)` 引用，部分互相引用（如 `button-primary-fill = brand-primary`）。
- `ctx.theme`（ThemeRuntime，浏览器服务）：
  - `register({ id, colorScheme: 'light'|'dark', tokens: Record<string,string> })` —— 注册主题（**单值 token + 固定配色**；重复 id 抛错；`system` 不可注册）。
  - `overrideTokens(source, tokens: Record<string, {light,dark}>)` —— 在活动主题上叠覆盖层（同 source 重调即替换整层；返回 disposer）。**这是皮肤层机制**。
  - `setTheme(id)` / `getTheme()` / `theme/change` 事件 / `exportInspectTokens()`。
- 呈现器（ui-layout 的 ThemePresenter）：`documentElement.style.colorScheme` + `body[data-ds-dark-theme]`（按 `active.colorScheme`）+ 把 `active.tokens` 作为内联变量写到 body。
- 持久化：`ui-theme.preference`（light/dark/system）写入 Host settings；index 响应由 Host 注入首帧引导脚本（但**只认识 light/dark/system**，第三方主题 id 会被误判为浅色）。
- 内置 Appearance 设置行（设置→通用→外观）的立方体是**写死的 light/dark/system**，不会列出第三方注册主题 —— 皮肤插件必须自带设置 UI。

### 2.4 Settings 白名单（关键坑）

- 浏览器经 api-proxy 只能读写白名单命名空间（`locale`、`ui-theme` 等内置）；第三方命名空间一律 `settings-not-exposed`。
- **绕行方案（官方预留）**：Host 半 `ctx.settings.register(ns, schema)` 持有 owner scope（进程内读写不受限），浏览器半经插件**自有 HTTP 路由**读写，数据仍落 `settings.yaml`。

### 2.5 WebServer 服务

- `ctx.webServer.register({ kind: 'exact'|'prefix', path, handler(req,res) })`（node http 语义）。
- `ctx.webServer.tapIndex(html => html)`：index 响应变换钩子（ui-theme 用它注入首帧主题脚本）。

---

## 3. 架构总览

```
┌─────────────────────────── dsh web 进程 ───────────────────────────┐
│  Host 半 (src/host.js)                                              │
│   ├─ ctx.settings.register('skin-pack', SkinPackSettingsSchema)     │  owner scope
│   ├─ ctx.webServer.register('/skin-pack/*')                         │
│   │    GET/PUT /prefs ── 偏好读写（净化→settings.update）            │
│   │    POST /wallpaper ─ 本地上传 → $DSH_HOME/skin-pack/wallpapers/ │
│   │    GET  /wallpaper/<id> ─ 托管壁纸（白名单扩展名+防穿越）          │
│   └─ ctx.webServer.tapIndex ─ 内联 __DSH_SKIN_BOOT__（偏好+壁纸URL） │
│                                + 修正 ui-theme 对皮肤主题 id 的配色   │
└────────────────────────────────────────────────────────────────────┘
        ▲ 同源 fetch（不经 api-proxy，无 CORS 面）
┌─────────────────────────── 浏览器页面 ─────────────────────────────┐
│  浏览器半 (src/client.js → dist/client.js，__ModuleLoader__ 工厂)    │
│   ├─ 引导：读 __DSH_SKIN_BOOT__ → 立即应用（无闪白）→ 再 GET /prefs   │
│   │        校准                                                     │
│   ├─ ctx.theme.overrideTokens：家族层(89) + 强调色层 + 壁纸层         │
│   │        每层 {light,dark} 双值 → 浅/深/跟随系统天然成立            │
│   ├─ ctx.theme.setTheme(prefs.scheme)                               │
│   ├─ 壁纸 DOM 层（#dsh-skin-wallpaper，fixed z-index:-1）+ 样式注入   │
│   ├─ ctx.slots.inject('settings.general.item') → 皮肤设置卡片        │
│   └─ ctx.locale.register('settings.skin', {zh, en})                 │
└────────────────────────────────────────────────────────────────────┘
```

### 3.1 数据流（一次设置变更）

1. 用户在皮肤卡片操作 → `commit(nextPrefs)`；
2. 乐观本地生效：`applyLayers(ctx.theme, nextPrefs)`（签名去重）+ `syncWallpaper` DOM；
3. `PUT /skin-pack/prefs` → Host 净化 → `settings.update(SETTINGS_NS, prefs)` → 落 `settings.yaml`；
4. 返回规范化后的 prefs → 再次 `applyLayers`（**签名相同，零重建**）→ 对齐服务端值。

### 3.2 为什么用 overrideTokens 家族层而不是 register 主题

| 方案 | 固定配色？ | 'system' 偏好 | 结论 |
|---|---|---|---|
| `register({id, colorScheme})` | 是（单值 token） | 解析到**内置** light/dark，家族失效 | 需注册成对 id，体验割裂 |
| **overrideTokens 家族层**（双值对） | 否，`composeActive` 按活动配色取用 | 天然跟随 | ✅ 采用 |

`register` 仍保留在 palettes 里导出（`buildThemeDefinitions`），作为注册式主题的备选路径与巡检入口；v0.1 应用侧只用覆盖层。

---

## 4. 包结构与构建链

```
dsh-skin-pack/
├── package.json              # dsh.bundle.patch + dsh.client + exports + peerDeps
├── cordis.patch.yml          # bundle 补丁：insert 皮肤插件行（免手改 profile）
├── src/
│   ├── host.js               # Host 半：settings/路由/tapIndex
│   ├── client.js             # 浏览器半入口（单文件，仅本地+seed import）
│   ├── themes/palettes.js    # 家族原语 → 角色派生 → token 映射 → 三层构建器
│   └── shared/
│       ├── constants.js      # 纯常量（Host/Client 共用契约面，零 import）
│       ├── color.js          # 纯颜色工具（hex/rgba/混色/对比前景）
│       ├── settings.js       # schema + 净化（仅 Host，依赖 schemastery）
│       └── contract.js       # HTTP 契约与响应辅助（仅 Host）
├── scripts/build-client.mjs  # 零依赖迷你打包器（内联本地模块 → CJS factory）
├── tests/verify.mjs          # 离线验证（调色板/Host 纯函数/客户端 apply 垫片）
└── dist/client.js            # 构建产物（已提交，安装即用）
```

### 4.1 构建链

```
node scripts/build-client.mjs [--check] [--watch]
  src/client.js ──(内联 src/themes/palettes.js, src/shared/{constants,color}.js)──▶
  dist/client.js = window.__ModuleLoader__.load({ id:'dsh-skin-pack', factory: (require)=>{…} })
```

- 打包器规则：本地 `import` → `__registry` 查表（依赖拓扑先序发射）；`react` 等 seed import → `__require('react')`；**其它 npm 包直接构建报错**（强制「外部依赖打进 bundle」纪律，防止运行时 require 漏网）。
- `--check` 额外做 Node 冒烟：加载产物、断言 bundle id 与 `inject` 形状。
- 发布到 npm 前的生产链（可选升级）：tsdown（CJS 单文件）+ 包装脚本，`deps.alwaysBundle` 打进 `schemastery` 等；本骨架零依赖已覆盖同样约束。

### 4.2 package.json 关键声明

```jsonc
"main": "src/host.js",                     // Host 入口（Loader 行）
"exports": {
  ".": "./src/host.js",
  "./client": "./dist/client.js",          // 浏览器 bundle（client-modules 服务路径）
  "./cordis.patch.yml": "./cordis.patch.yml"
},
"dsh": {
  "bundle": { "patch": "./cordis.patch.yml" },   // 自动入 bundles 栈
  "client": {
    "platform": "web",
    "immediately": true,                          // 首帧前预取，防闪白
    "inject": ["@deepseek-ai/dsh-client-runtime",
               "@deepseek-ai/dsh-client-locale",
               "@deepseek-ai/dsh-client-ui-slots"] // 图依赖边（先于本 bundle 加载）
  }
}
```

### 4.3 cordis.patch.yml

```yaml
- insert:
    - id: skin-pack
      name: 'dsh-skin-pack'
```

bundle 补丁按 `dsh.profile.bundles` 顺序应用（在 `dsh-web-app` 之后），`insert` 追加到列表尾部 → 皮肤行在 `ui-theme` 之后挂载，浏览器 apply 时 `ctx.theme` 必然可用。

---

## 5. 主题系统设计（核心）

### 5.1 三层模型：原语 → 角色 → token

```
家族原语 (13色 × 2配色)         语义角色 (~60)               token (89)
┌─────────────────────┐   ┌──────────────────────┐   ┌──────────────────┐
│ bg/surface/surface2/│   │ bg/bgOverlay/…        │   │ --dsw-alias-bg-* │
│ surface3/sidebar/   │──▶│ border1..4 = α(text)  │──▶│ --dsw-alias-*    │
│ bubble/text/subtext/│   │ brand/brandHover/…    │   │ --dsw-specific-* │
│ muted/brand/ok/     │   │ hover/active/…        │   │                  │
│ warn/err            │   │ md* / sb* / 状态色…    │   │                  │
└─────────────────────┘   └──────────────────────┘   └──────────────────┘
```

- **新增一个家族 = 只写 26 个色值**（13 原语 × 2 配色），其余全部确定性派生（`palettes.js: familyRoles`）。
- 派生规则示例：边框 = 文字色低透明度（浅色阶梯 0.06/0.10/0.14/0.18，深色 0.10/0.16/0.20/0.26）；主按钮 = 品牌色，hover = 品牌色变暗 12%；hover 交互态 = 文字色 α 6~16%（强调 hover 用品牌色 α）；tooltip/toast = 文字色偏表面 85%/75%。
- `TOKEN_ROLES` 把 89 个 token 全部映射到角色 → **主题全 token 覆盖**（ui-theme 官方不校验第三方覆盖完整性，我们主动做到 100%）。

### 5.2 主题家族（v0.1 三套）

| 家族 | 定位 | 浅色品牌 | 深色品牌 | 浅色底 | 深色底 |
|---|---|---|---|---|---|
| 极光 aurora | DeepSeek 蓝基因，通透现代 | `#4176e6` | `#5b8cff` | `#f6f7fb` | `#0f131c` |
| 琥珀 amber | 暖咖啡色系，治愈复古 | `#c9771e` | `#e8a33d` | `#faf6ee` | `#1c1813` |
| 墨玉 mono | 极简黑白灰，高对比专注 | `#2e2e33` | `#cfcfd4` | `#f7f7f8` | `#0d0d0f` |
| QQ 2008 | 经典蓝白回忆杀，青春回来了 | `#1683ce` | `#2b8fce` | `#eaf1f8` | `#101a26` |
| 赛博朋克 cyberpunk | 霓虹夜城，赛博心跳（动效家族） | `#d61f7f` | `#ff2d95` | `#f2f0fa` | `#0a0a12` |

> 视觉验证：QQ2008 家族经独立视觉验证子 agent 检查（`docs/visual/VERIFY.md`），与 QQ2008 经典界面「基本一致 ✅」；模拟界面见 `docs/visual/qq2008.html`（浏览器打开可看效果）。Cyberpunk 家族见 `docs/visual/cyberpunk.html`。

完整色值见 `src/themes/palettes.js: FAMILIES`；每个家族派生 89 token × 2 配色，覆盖全部别名/特定 token。

### 5.3 强调色层

用户自定义 hex → 覆盖品牌系 token（brand-primary / brand-primary-invert / brand-new-color / brand-text(对比前景) / button-primary-*/button-info-* / interactive-bg-hover-accent / state-business-* / label-primary-bluish / sidebar-nav-item-active-accent / bubble-highlight）。暗色模式对填充类自动提亮 12% 保可读。`''` = 家族默认（移除层）。

### 5.4 壁纸层（可读性规则）

- **半透明**（`α = 1 - 透出强度`）：主表面 —— bg-base、bg-layer-1、侧边栏、气泡、输入框、模块平台、选择器、tip；
- **保持不透明**：bg-layer-2/3（面板）、bg-overlay（弹层）、tooltip、toast、menu —— **设置面板与弹层必须文字清晰**（社区插件血泪教训：全表面半透明导致文字不可读）；
- **轻微半透明**（+0.16~0.2 α）：代码块与行内代码 —— 保代码可读；
- 雾色：auto → 浅色白雾 `#f7f8fa` / 深色黑雾 `#14161b`；light/dark 强制；**none → 用主题自身表面色**（`resolveSchemeColor` 从家族定义取每配色的 bg-base）。

### 5.5 主题应用时序

1. 浏览器 bundle 首帧前执行（`immediately: true`）：读 `__DSH_SKIN_BOOT__`（Host 内联）→ 建壁纸 DOM → 应用三层 → `setTheme(prefs.scheme)`；
2. `composeActive` 按活动配色从每层取 `{light|dark}` 值 → 呈现器写 body 内联变量；
3. 用户切换（家族/强调色/壁纸）→ `commit()` 乐观应用 + 持久化（§3.1）；
4. 用户在内置 Appearance 点浅/深/系统 → `ui-theme.preference` 变化 → 活动配色变 → **覆盖层双值自动跟随，零代码介入**。

### 5.6 签名去重（防重入风暴）

`overrideTokens` 会同步 `publish()` 发 `theme/change`（社区实测不设防会 500+ 层递归）。本设计每层一个签名：

```js
familySig ← prefs.family
accentSig ← prefs.accent
wpSig     ← JSON([kind, value, fit, opacity, fog, family])
```

签名不变 → **绝不调用** overrideTokens；变化 → 同 source 重调即替换整层。`tests/verify.mjs` 用垫片验证了「同值 setAccent 不新增调用」与「opacity 0 走 dispose」。

---

## 6. 设置与持久化

### 6.1 Schema（schemastery，`settings.js`）

```ts
namespace 'skin-pack':
  family:   'aurora' | 'amber' | 'mono'        (default 'aurora')
  scheme:   'light' | 'dark' | 'system'        (default 'system')
  accent:   string (hex, '' = 家族默认)
  wallpaper:
    kind:   'none' | 'url' | 'upload'          (default 'none')
    value:  string (URL 或上传文件 id)
    fit:    'cover' | 'contain' | 'stretch'
    opacity: number 0..0.9                     (default 0.35)
    fog:    'auto' | 'light' | 'dark' | 'none'
```

### 6.2 HTTP 契约（同源）

| 路由 | 方法 | 请求 | 响应 |
|---|---|---|---|
| `/skin-pack/prefs` | GET | – | `{ok, prefs, wallpaperUrl}` |
| `/skin-pack/prefs` | PUT | 偏好 JSON（净化后整体替换） | 同上 |
| `/skin-pack/wallpaper` | POST | 图片原始 body（content-type 白名单 png/jpeg/webp/gif，≤10MB） | `{ok, url}` |
| `/skin-pack/wallpaper/<id>` | GET | – | 图片（一年缓存） |

安全：文件 id 白名单正则（防路径穿越）、扩展名→content-type 白名单、body 上限、JSON 净化后再写 settings（`normalizePrefs` 兜底所有字段）。

### 6.3 无闪白引导

Host `tapIndex` 注入：

```html
<script>
  window.__DSH_SKIN_BOOT__ = { prefs, wallpaperUrl };
  // 若 ui-theme.preference 是本插件主题 id（如 'aurora-dark'），
  // 修正 ui-theme 首帧脚本的误判（它只认 light/dark/system）
  document.documentElement.style.colorScheme = …;
  document.body.toggleAttribute('data-ds-dark-theme', …);
</script>
```

浏览器同步读 `__DSH_SKIN_BOOT__` 初始化，随后 `GET /prefs` 校准（引导数据可能过期）。

---

## 7. 设置 UI（自带，因为内置 Appearance 不列第三方主题）

- 槽位：`ctx.slots.inject('settings.general.item', …)`，`id: 'skin-pack'`，`order: 20`（Appearance=10 之后）。
- 内容（`client.js: SkinSection`）：
  - 家族卡片（品牌色色块 + 名称 + 说明）；
  - 配色模式分段控件（浅/深/跟随系统 → `setTheme`）；
  - 强调色：预设色板（8 个）+ 自定义取色器；
  - 壁纸：来源（无/URL/上传）、URL 输入、文件上传、填充方式、透出强度滑杆（0~90%）、雾色。
- 本地化：`ctx.locale.register('settings.skin', {zh, en})`（键集以 zh 为准，en 核对完整）。

---

## 8. 安装与使用

```bash
# 1. 构建（零依赖）
npm run build                 # 或直接用已提交的 dist/client.js

# 2. 安装进 web profile（包名按实际发布名替换）
dsh plugin --profile web add "file:/path/to/dsh-skin-pack"

# 3. 重启
dsh web                       # 打开 设置 → 通用 → 皮肤
```

> 因为本包声明 `dsh.bundle.patch`，`dsh plugin add` 的 reconcile 会自动把它追加进 `dsh.profile.bundles`，**无需手改 cordis.patch.yml**（骨架的 cordis.patch.yml 是 bundle 自带补丁，随包生效）。
>
> 无 bundle 声明的纯 client 包才需要手改 profile 的 `cordis.patch.yml` 登记一行（社区插件的常见做法）；本设计采用 bundle 方式，安装即用。

卸载：`dsh plugin --profile web remove dsh-skin-pack`（bundle 层与依赖一并移除；壁纸文件留在 `$DSH_HOME/skin-pack/`，可手动清理）。

---

## 9. 开发工作流与测试

### 9.1 本地开发

- 改源码 → `npm run build`（或 `npm run watch`）→ 重启 `dsh web`；
- **pnpm file: 依赖是硬链接副本，改源码不生效** —— 开发期把 profile 的 node_modules 里的包换成目录联接（junction）直连本仓库，配合 `watch` 热更（client 侧还有 `dsh-client-hmr` 的 reload 链，见 dsh-web-app 补丁注释）；
- 独立实例测试：另起 `DSH_HOME=…` + `--port 3090` 的 profile，不动正式 3080。

### 9.2 离线验证（本仓库自带）

```bash
node scripts/build-client.mjs --check   # 构建 + 冒烟（bundle id / inject 形状）
node tests/verify.mjs                   # 调色板 / Host 纯函数 / 客户端 apply 垫片
```

`verify.mjs` 在 vm 垫片里真实执行打包产物：断言 6 定义 × 89 token 全合法、三层应用、**签名去重**（同值不重建）、dispose 路径、设置面板注册、卸载清理。

### 9.3 E2E（发布前建议）

参考社区实践（dsh-skin-alphacoders）：独立 DSH_HOME + 端口起测试实例，puppeteer-core 驱动系统 Chrome，断言：皮肤应用、浅/深切换、壁纸显示、持久化（重启恢复）、上传、卸载恢复。

---

## 10. 风险与规避

| 风险 | 规避 |
|---|---|
| **settings 白名单**：浏览器写第三方 namespace 被拒 | Host owner scope + 自有路由（§6.2），已是官方预留扩展点 |
| **overrideTokens 重入风暴**（theme/change 同步发布） | 每层签名去重（§5.6）；**不在 theme/change 监听器里无条件重建**；测试覆盖 |
| **全表面半透明 → 文字不可读** | 面板类 token 保持不透明（§5.4）；透出强度上限 0.9 |
| **token 覆盖不完整 → 局部突兀** | TOKEN_ROLES 100% 覆盖 89 个别名/特定 token（verify 断言） |
| **ui-theme 首帧误判皮肤主题 id** | tapIndex 修正脚本（§6.3） |
| **客户端 bundle 意外 require 外部包** | 打包器白名单强制报错（§4.1） |
| **pnpm file: 硬链接不生效** | 开发期目录联接直连（§9.1） |
| **版本漂移**（rc.x token 增删） | `exportInspectTokens()` 巡检 + `verify.mjs` 覆盖断言；派生模型让新增 token 只需补映射 |
| **注册主题 id 与 preference 耦合**（register 后卸载导致 preference 悬空） | 应用侧不用 register 语义（用覆盖层），天然规避 |

---

## 11. 验收标准

- [ ] `dsh plugin --profile web add "file:…"` 后重启即生效，无需手改配置；
- [ ] 3 家族 × 浅/深/跟随系统均可选；与内置 Appearance 切换互不打架；
- [ ] 强调色自定义生效，暗色模式可读；
- [ ] 壁纸 URL/上传均可用；透出强度 0~90%；雾色四种模式正确；设置面板本身始终不透明可读；
- [ ] 重启后全部偏好恢复；卸载后恢复默认主题、无残留覆盖层；
- [ ] `node scripts/build-client.mjs --check && node tests/verify.mjs` 全绿；
- [ ] 页面无控制台报错；`theme/change` 无重入风暴（连续操作无性能劣化）。

---

## 12. 附录 A：token 全量清单（实测 `design-platform.css`）

### 12.1 静态色板 `--dsw-static-*`（73 个，两配色共用）

`neutral(-bluish)` 00/50/60/75/100/150/200/250/300/400/500/550/600/700/750/800/850/875/900/950/1000；`blue` 50/50p/75/100/300/400/450/500/600/800/900/950；`deepseek` 50/100/200/300/400/450/500/600/700-delete/800/900；`green` 100/400/500/900；`red` 50/100/400/500/600/900；`amber` 100/400/500/600/900。（完整值见 `dsh-client-ui-theme/lib/styles/design-platform.css`，皮肤无需覆盖静态层。）

### 12.2 语义别名 `--dsw-alias-*`（78 个，主题覆盖目标）

| token | 浅色默认 | 深色默认 |
|---|---|---|
| `--dsw-alias-bg-base` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-950)` |
| `--dsw-alias-bg-layer-1` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-875)` |
| `--dsw-alias-bg-layer-2` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-bg-layer-3` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-alias-bg-mask-1` | `rgba(0, 0, 0, 0.24)` | `rgba(0, 0, 0, 0.5)` |
| `--dsw-alias-bg-mask-2` | `rgba(0, 0, 0, 0.12)` | `rgba(0, 0, 0, 0.2)` |
| `--dsw-alias-bg-mask-3` | `rgba(0, 0, 0, 0.48)` | `rgba(0, 0, 0, 0.48)` |
| `--dsw-alias-bg-mask-drop` | `rgba(255, 255, 255, 0.7)` | `rgba(39, 39, 48, 0.7)` |
| `--dsw-alias-bg-mask-photo` | `rgba(0, 0, 0, 0.88)` | `rgba(0, 0, 0, 0.88)` |
| `--dsw-alias-bg-module-platform` | `var(--dsw-static-neutral-bluish-60)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-alias-bg-multi-select` | `var(--dsw-static-neutral-bluish-60)` | `var(--dsw-static-neutral-850)` |
| `--dsw-alias-bg-overlay` | `var(--dsw-static-neutral-bluish-150)` | `var(--dsw-static-neutral-bluish-700)` |
| `--dsw-alias-bg-skeleton` | `rgba(0, 0, 0, 0.04)` | `rgba(255, 255, 255, 0.08)` |
| `--dsw-alias-border-inverted` | `rgba(0, 0, 0, 0)` | `rgba(255, 255, 255, 0.06)` |
| `--dsw-alias-border-inverted2` | `rgba(0, 0, 0, 0)` | `rgba(255, 255, 255, 0.08)` |
| `--dsw-alias-border-l1` | `rgba(0, 0, 0, 0.04)` | `rgba(255, 255, 255, 0.06)` |
| `--dsw-alias-border-l2` | `rgba(0, 0, 0, 0.1)` | `rgba(255, 255, 255, 0.12)` |
| `--dsw-alias-border-l2-darkmode-thin` | `rgba(0, 0, 0, 0.1)` | `rgba(255, 255, 255, 0.06)` |
| `--dsw-alias-border-l3` | `rgba(0, 0, 0, 0.12)` | `rgba(255, 255, 255, 0.16)` |
| `--dsw-alias-border-l4` | `rgba(0, 0, 0, 0.16)` | `rgba(255, 255, 255, 0.2)` |
| `--dsw-alias-brand-primary` | `var(--dsw-static-neutral-bluish-1000)` | `var(--dsw-static-neutral-bluish-50)` |
| `--dsw-alias-brand-primary-invert` | `var(--dsw-static-neutral-bluish-1000)` | `var(--dsw-static-neutral-bluish-50)` |
| `--dsw-alias-brand-primary-new-colorprimary-new-color` | `rgb(65, 118, 230)` | `var(--dsw-static-deepseek-450)` |
| `--dsw-alias-brand-text` | `var(--dsw-static-neutral-bluish-1000)` | `var(--dsw-static-neutral-bluish-50)` |
| `--dsw-alias-button-contrast-fill` | `var(--dsw-static-neutral-bluish-700)` | `var(--dsw-static-neutral-bluish-50)` |
| `--dsw-alias-button-elevated-fill` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-alias-button-floating-fill` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-button-floating-hover` | `var(--dsw-static-neutral-bluish-75)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-alias-button-ghost-active-border` | `var(--dsw-static-neutral-bluish-500)` | `var(--dsw-static-neutral-bluish-600)` |
| `--dsw-alias-button-ghost-active-fill` | `var(--dsw-static-neutral-bluish-100)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-alias-button-ghost-active-hover` | `var(--dsw-static-neutral-bluish-150)` | `var(--dsw-static-neutral-bluish-700)` |
| `--dsw-alias-button-info-fill` | `var(--dsw-static-deepseek-500)` | `var(--dsw-static-deepseek-400)` |
| `--dsw-alias-button-info-hover` | `var(--dsw-static-deepseek-400)` | `var(--dsw-static-deepseek-500)` |
| `--dsw-alias-button-primary-dimmed` | `var(--dsw-static-neutral-bluish-100)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-alias-button-primary-fill` | `var(--dsw-alias-brand-primary)` | `var(--dsw-alias-brand-primary)` |
| `--dsw-alias-button-primary-hover` | `var(--dsw-static-neutral-bluish-750)` | `var(--dsw-static-neutral-bluish-100)` |
| `--dsw-alias-button-tool-bar-fill` | `rgba(84, 85, 87, 0.5)` | `rgba(84, 85, 87, 0.5)` |
| `--dsw-alias-button-tool-bar-fill-invisible` | `rgba(31, 31, 31, 0.36)` | `rgba(31, 31, 31, 0.36)` |
| `--dsw-alias-button-tool-bar-hover` | `rgba(84, 85, 87, 0.6)` | `rgba(84, 85, 87, 0.6)` |
| `--dsw-alias-interactive-bg-active` | `rgba(38, 49, 72, 0.1)` | `rgba(255, 255, 255, 0.14)` |
| `--dsw-alias-interactive-bg-hover` | `rgba(38, 49, 72, 0.06)` | `rgba(255, 255, 255, 0.08)` |
| `--dsw-alias-interactive-bg-hover-accent` | `rgba(38, 49, 72, 0.14)` | `rgba(255, 255, 255, 0.24)` |
| `--dsw-alias-interactive-bg-hover-danger` | `rgba(236, 19, 19, 0.05)` | `rgba(242, 90, 90, 0.15)` |
| `--dsw-alias-interactive-bg-hover-solid` | `var(--dsw-static-neutral-bluish-75)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-alias-label-caption` | `var(--dsw-static-neutral-bluish-400)` | `var(--dsw-static-neutral-bluish-600)` |
| `--dsw-alias-label-dimmed` | `var(--dsw-static-neutral-bluish-200)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-alias-label-primary` | `var(--dsw-static-neutral-bluish-1000)` | `var(--dsw-static-neutral-bluish-50)` |
| `--dsw-alias-label-primary-bluish` | `var(--dsw-static-blue-900)` | `var(--dsw-static-neutral-bluish-50)` |
| `--dsw-alias-label-primary-dimmed` | `var(--dsw-static-neutral-bluish-950)` | `var(--dsw-static-neutral-bluish-100)` |
| `--dsw-alias-label-primary-foreground` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-1000)` |
| `--dsw-alias-label-primary-inverted` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-alias-label-secondary` | `var(--dsw-static-neutral-bluish-700)` | `var(--dsw-static-neutral-bluish-300)` |
| `--dsw-alias-label-tertiary` | `var(--dsw-static-neutral-bluish-600)` | `var(--dsw-static-neutral-bluish-400)` |
| `--dsw-alias-markdown-citation` | `var(--dsw-static-neutral-bluish-100)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-alias-markdown-code-block` | `var(--dsw-static-neutral-bluish-50)` | `var(--dsw-static-neutral-bluish-900)` |
| `--dsw-alias-markdown-code-block-banner` | `var(--dsw-static-neutral-bluish-50)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-markdown-code-segment-selected` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-alias-markdown-code-segment-unselected` | `var(--dsw-static-neutral-bluish-75)` | `var(--dsw-static-neutral-bluish-900)` |
| `--dsw-alias-markdown-inline-code` | `var(--dsw-static-neutral-bluish-100)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-markdown-placeholder` | `var(--dsw-static-neutral-bluish-60)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-markdown-tag` | `var(--dsw-static-neutral-bluish-75)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-alias-scrollbar-bg-l1` | `var(--dsw-static-neutral-200)` | `var(--dsw-static-neutral-700)` |
| `--dsw-alias-scrollbar-bg-l2` | `var(--dsw-static-neutral-200)` | `var(--dsw-static-neutral-600)` |
| `--dsw-alias-scrollbar-hover-l1` | `var(--dsw-static-neutral-300)` | `var(--dsw-static-neutral-600)` |
| `--dsw-alias-scrollbar-hover-l2` | `var(--dsw-static-neutral-300)` | `var(--dsw-static-neutral-550)` |
| `--dsw-alias-state-business-primary` | `var(--dsw-static-deepseek-500)` | `var(--dsw-static-deepseek-400)` |
| `--dsw-alias-state-business-tertiary` | `var(--dsw-static-deepseek-100)` | `var(--dsw-static-deepseek-800)` |
| `--dsw-alias-state-error-primary` | `var(--dsw-static-red-600)` | `var(--dsw-static-red-400)` |
| `--dsw-alias-state-error-secondary` | `var(--dsw-static-red-400)` | `var(--dsw-static-red-400)` |
| `--dsw-alias-state-success-primary` | `var(--dsw-static-green-500)` | `var(--dsw-static-green-500)` |
| `--dsw-alias-state-success-secondary` | `var(--dsw-static-green-400)` | `var(--dsw-static-green-400)` |
| `--dsw-alias-state-success-tertiary` | `var(--dsw-static-green-100)` | `var(--dsw-static-green-900)` |
| `--dsw-alias-state-warn-label` | `var(--dsw-static-amber-600)` | `var(--dsw-static-amber-600)` |
| `--dsw-alias-state-warn-primary` | `var(--dsw-static-amber-500)` | `var(--dsw-static-amber-500)` |
| `--dsw-alias-state-warn-secondary` | `var(--dsw-static-amber-400)` | `var(--dsw-static-amber-400)` |
| `--dsw-alias-state-warn-tertiary` | `var(--dsw-static-amber-100)` | `var(--dsw-static-amber-900)` |
| `--dsw-alias-toast-bg` | `var(--dsw-static-neutral-bluish-800)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-alias-tooltip-bg` | `var(--dsw-static-neutral-bluish-850)` | `var(--dsw-static-neutral-bluish-750)` |

### 12.3 组件特定 `--dsw-specific-*`（11 个）

| token | 浅色默认 | 深色默认 |
|---|---|---|
| `--dsw-specific-bubble` | `var(--dsw-static-deepseek-50)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-specific-bubble-highlight` | `var(--dsw-static-deepseek-200)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-specific-input-major` | `var(--dsw-static-neutral-bluish-00)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-specific-login-input` | `var(--dsw-static-neutral-bluish-50)` | `var(--dsw-static-neutral-bluish-900)` |
| `--dsw-specific-menu` | `var(--dsw-alias-bg-layer-3)` | `var(--dsw-alias-bg-layer-3)` |
| `--dsw-specific-selector` | `var(--dsw-static-neutral-bluish-60)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-specific-sidebar-fill` | `var(--dsw-static-neutral-bluish-50)` | `var(--dsw-static-neutral-bluish-900)` |
| `--dsw-specific-sidebar-nav-item-active` | `var(--dsw-static-neutral-bluish-100)` | `var(--dsw-static-neutral-bluish-750)` |
| `--dsw-specific-sidebar-nav-item-active-accent` | `var(--dsw-static-deepseek-100)` | `var(--dsw-static-neutral-bluish-800)` |
| `--dsw-specific-sidebar-nav-item-hover` | `var(--dsw-static-neutral-bluish-75)` | `var(--dsw-static-neutral-bluish-850)` |
| `--dsw-specific-tip` | `var(--dsw-static-neutral-bluish-60)` | `var(--dsw-static-neutral-bluish-800)` |

---

## 13. 附录 B：关键代码位置（本地实证）

| 机制 | 文件（`~/dsh/profiles/node_modules/`） |
|---|---|
| 主题 token 样式表 | `@deepseek-ai/dsh-client-ui-theme/lib/styles/design-platform.css` |
| ThemeRuntime / register / overrideTokens | `@deepseek-ai/dsh-client-ui-theme/lib/client.js`、`lib/types/client/index.d.ts` |
| 主题偏好注册 / 首帧引导 | `@deepseek-ai/dsh-client-ui-theme/lib/index.js` |
| 呈现器（DOM 应用） | `@deepseek-ai/dsh-client-ui-layout/lib/client.js`（ThemePresenter） |
| 客户端模块扫描 / bundle 路由 / __DSH_BOOT__ | `@deepseek-ai/dsh-client-modules/lib/index.js` |
| 模块加载器（seed / factory 契约） | `@deepseek-ai/dsh-web-frontend/dist/assets/index-*.js` |
| settings 服务（register/update/replace） | `@deepseek-ai/dsh-settings/lib/index.js` |
| webserver（register/tapIndex） | `@deepseek-ai/dsh-host-webserver/lib/index.js` |
| bundle reconcile / 插件管理 | `@deepseek-ai/dsh/lib/plugin-*.js` |
| profile 组合 | `@deepseek-ai/dsh/lib/profile-boot-*.js` |
| 浏览器名录（ui-theme 行等） | `@deepseek-ai/dsh-web-app/cordis.patch.yml` |

---

## 14. 附录 C：参考

- 官方主题包 README：`@deepseek-ai/dsh-client-ui-theme/README.zh.md`
- 社区壁纸皮肤插件复盘（settings 白名单 / 重入 / 硬链接等坑）：[从零给 DeepSeek Harness 写一个壁纸皮肤插件](https://jishuzhan.net/article/2088874485511241730)
- 社区主题插件（结构参考）：[dsh-skin](https://www.npmjs.com/package/dsh-skin)、[dsh-neu-theme](https://github.com/Lhy723/dsh-neu-theme)、[dsh-columbina-theme](https://www.npmjs.com/package/dsh-columbina-theme)
