# dsh-skin-pack 审核报告（子agent 2：审核与优化）

> 版本：1.0 ｜ 日期：2025-08-19 ｜ 审核对象：`docs/PLAN.md`（v0.2）+ 全部现有代码（`src/`、`scripts/`、`tests/`、`dist/`）
> 方法：对 `docs/PLAN.md` 的每一条机制论断，对照 rc.7 运行时源码逐项核验（`~/dsh/profiles/node_modules/@deepseek-ai/*`，非自写垫片）；对代码做正确性/安全/健壮性/可读性审查；P0 与明显 P1 直接修复并重建 `dist/client.js`。

---

## 1. 审核结论（TL;DR）

**方案整体成立、机制论断全部属实**（子agent 1 的 PLAN 与 rc.7 运行时契约核对 100% 一致），但代码现状存在 **2 个 P0 崩溃/分叉缺陷、6 个 P1 正确性/安全/文案缺陷**，其中 PLAN 已识别 4 项（P0-1、P0-2、P1-1、P1-2），**另有 4 项是 PLAN 遗漏项，本次审核新增**（乱序回包竞态、错误文案不翻译、家族名 i18n 写死 zh、上传无魔数校验/无 nosniff）。全部 P0/P1 已直接修复，`npm run verify` 全绿（含真实 @deepseek-ai 依赖下跑 Host 纯函数段）。

**逐项核验事实（均有源码出处）**：

| 机制论断（PLAN） | 核验结果 | 出处 |
|---|---|---|
| slots.register 的 store 必须是 DefineStore handle（带 `create()`），自制 `createStore` 渲染即崩 | ✅ 属实 | `dsh-client-runtime/lib/client.js:295` `resolveStore()` → `handle.create()`；`dsh-client-web-react/lib/index.js:454` `useStore` 仅当 `storeOf` 有值 |
| ui-theme 用 `defineStore({init, actions})`，`inject(actions)` 绑定即推送 | ✅ 属实（且这就是标准样板） | `dsh-client-ui-theme/lib/client.js:107-115, 1284-1301` |
| theme/change 快照含 `preference`；`setTheme` 同值早退；外部面板变更经 adopt() 再 publish | ✅ 属实 | `ui-theme/client.js:1132-1145, 1196-1201, 1225` |
| overrideTokens 接受 `{light,dark}` 双值对，裸字符串抛错；同 source 重调替换整层；旧 disposer 变 no-op | ✅ 属实 | `ui-theme/client.js:1182-1210, 1233-1252` |
| ui-theme preference schema 只允许 light/dark/system → `parseThemeId` 分支是死代码 | ✅ 属实 | `ui-theme/client.js:933-952` `THEME_PREFERENCES`；`host.set` 仅 `isThemePreference` 时写入 |
| 家族从不 register → `theme.getTheme().themes` 查不到 → fog:none 静默回落常量色 | ✅ 属实 | `ThemeRuntime.themes = [...BUILTIN_THEMES]`（无家族定义） |
| 构建链 seed 白名单 / `--check` 冒烟 / 拓扑先序 | ✅ 属实 | `scripts/build-client.mjs` |
| 浏览器 require 解析图依赖边（`endsWith('/client')` 切片） | ✅ 属实（修正一处：应写带 `/client` 后缀的 specifier，见 §3.2） | shell bundle `M6 = n.endsWith("/client")?n.slice(0,-7):n`；ui-theme 实际 `require("@deepseek-ai/dsh-client-runtime/client")` |

---

## 2. 逐项审核结论表

### 2.1 机制符合性

| 项 | 结论 | 问题与修正 |
|---|---|---|
| overrideTokens 双值对语义 | ✅ 通过 | 三层调用全部输出 `{light,dark}` 对，通过运行时 `validateOverrides`（裸字符串直接抛错）。详见 §2.2 的 P2-8 优化 |
| setTheme 与 ui-theme preference | ✅ 通过 | `setTheme('light'\|'dark'\|'system')` 均合法；同值早退；仅内置三值写 host scope。P0-2 防环论证成立（实测快照含 preference） |
| slots.register 契约（store/useStore/inject/t/locale） | ❌ 问题（P0-1）→ 已修复 | 自制 `createStore` 无 `create()`；且 `inject` 未接收 actions，store 无法被写入。已按 ui-theme AppearanceRow 样板改为 `defineStore` + `inject(actions)` 绑定 |
| dsh.client 声明 | ✅ 通过（需一处配套） | `inject: [runtime, locale, ui-slots]` 正确；但 bundle 若要 import runtime，`SEED_MODULES` 需加 `@deepseek-ai/dsh-client-runtime/client`（已加） |
| bundle 构建契约 | ✅ 通过 | 拓扑先序、seed 白名单报错、`--check` 冒烟均正确；`dist/` 与 `src/` 已重建一致 |

### 2.2 正确性

| 项 | 结论 | 问题与修正 |
|---|---|---|
| 签名去重是否真防重入 | ✅ 通过 | 三个签名都在调用 `overrideTokens` **之前**赋值，且签名覆盖全部层输入（壁纸层含 family，因 fog:none 依赖家族底色）；theme/change 同步 emit 不会重入 |
| dispose 路径完整性 | ⚠️ 问题（P2）→ 已顺手修复 | ① 清理 effect 不删 `style` 标签（HMR/卸载残留）→ 已补；② 异步回调（校准/commit .then）在卸载后仍执行 → 已用 commitSeq + 校准守卫缓解；③ P2-8：替换层时先调旧 disposer 再重调，实测旧 disposer 在替换后是 no-op，先调反而多发一次 theme/change publish 且有瞬时空窗 → 已改为「同 source 直接重调，不再先 dispose」 |
| 异步竞态（乐观 vs 回包） | ❌ 问题（P1，PLAN 遗漏）→ 已修复 | 快速连续提交时乱序回包会把 UI 回拨到旧值；boot 校准回包会覆盖用户刚做的乐观修改。已加单调 `commitSeq` 守卫：只认最新提交的回包/回滚；校准仅在「用户尚未提交」时生效 |
| store 更新幂等 | ⚠️ 部分通过 | 同值重复应用幂等；乱序回包非幂等 → 已由 commitSeq 守卫覆盖 |

### 2.3 安全

| 项 | 结论 | 问题与修正 |
|---|---|---|
| 上传文件类型/大小 | ⚠️ 问题（P1，PLAN 遗漏）→ 已修复 | content-type 白名单 + 10MB 上限存在，但仅信客户端声明的 MIME（可伪造）→ 已加魔数校验（png/jpeg/gif 头字节、webp RIFF/WEBP）；响应缺 `X-Content-Type-Options: nosniff` → 已加。另：客户端 `file.type` 为空（部分系统）会直接 415 → 已加扩展名兜底 |
| 路径穿越 | ✅ 通过 | 文件 id 白名单 `[A-Za-z0-9._-]+` + `basename()` + `isFile()`；`..` 类输入被 URL 规范化与 isFile 双重拦截；GET/POST 均无写任意路径面 |
| JSON 净化 | ❌ 问题（P1-2，PLAN 已列）→ 已修复 | accent 仅截长不校验 hex，脏值可写盘并输出非法 CSS → `normalizePrefs` 已加 `ACCENT_HEX`（`^#[0-9a-f]{6}$`，容忍首尾空白）校验，不合法回落 `''`。另评估过 kind:'url' 的 scheme 白名单：**决定不做**（见下） |
| XSS | ✅ 通过 | 无 `innerHTML`；背景图经 CSSOM 属性赋值（单值解析，无法注入声明）；React 文本/属性自动转义；引导脚本 `<` → `\u003c`。kind:'url' 的脏值（`javascript:`）进 background-image 在现代浏览器无执行面，但为纵深防御已在客户端 `syncWallpaper` 加 http(s) 消费侧白名单（脏值不显示壁纸、不清空输入框——保留逐字输入体验，故不在 `normalizePrefs` 清空） |

### 2.4 可读性与维护性

| 项 | 结论 | 问题与修正 |
|---|---|---|
| 命名/注释 | ✅ 通过 | 命名清晰、注释与实测契约一致（本次修复后 client.js 头注已补充 runtime seed 例外说明） |
| 重复代码 | ⚠️ 轻微 | 客户端硬编码 `DEFAULT_PREFS` 形状与 settings.js 重复（client 不能 import settings.js，属必要重复，建议未来把默认值下沉到 constants.js，P2） |
| 死代码 | ⚠️ P2（保留 + 文档说明） | `parseThemeId` 经实测确认是死分支（preference 只可能 light/dark/system）。**决定保留**：成本为零、防御未来运行时变更；已在 REVIEW 说明，PLAN 的 P2-2「删除」可做可不做 |
| 未用参数 | ⚠️ P2 | `wallpaperOverrideTokens(prefs, accent, resolveSchemeColor)` 的 `accent` 参数未用（保留签名一致性），建议未来移除 |

### 2.5 遗漏项（错误处理 / 加载态 / 无障碍 / 边界输入）

| 项 | 结论 | 问题与修正 |
|---|---|---|
| 保存失败假回滚 | ❌ 问题（P1-1，PLAN 已列）→ 已修复 | `commit().catch` 只置 error 不真回滚，`error.persist`（"已回滚"）造假。已实现真实回滚：GET 服务端真值 → 恢复 prefs/wallpaperUrl/scheme/覆盖层/壁纸 DOM → 置 error；GET 也不可用时回退提交前本地快照 |
| 错误文案不翻译 | ❌ 问题（P1，PLAN 遗漏）→ 已修复 | 组件渲染 `error` 原始 key（显示 "error.persist" 字样）→ 改为 `t(error)` |
| 家族名 i18n 写死 zh | ❌ 问题（P1，PLAN 遗漏）→ 已修复 | 家族按钮用 `family.label.zh` / `family.description.zh`，en 界面显示中文 → 改用 `t('family.<id>')` / `t('family.desc.<id>')`，补齐 zh/en 键 |
| readBody 超限二次写 | ⚠️ P2（PLAN 已列 P2-7）→ 已顺手修复 | `req.destroy()` 后 catch 再 `sendError` 会二次抛错 → handler catch 加 `res.destroyed/writableEnded` 守卫 |
| Host 重复挂载 | ⚠️ P2（PLAN 已列 P2-3）→ 已顺手修复 | `settings.register`/`webServer.register`/`tapIndex` 重复即抛（实测）→ 均包 try/catch 告警跳过（防御性，HMR 路径） |
| body 守卫 | ⚠️ P2（PLAN 已列 P2-4）→ 已顺手修复 | `wallpaperEl()` 在 body 未就绪时 `appendChild` 抛错 → 挂一次性 DOMContentLoaded 重试 |
| 加载态 | ⚠️ P2（保留） | `loaded` 字段仍未用于 UI；校准完成前显示默认值。本期保留（PLAN P2-9 同意见） |
| 无障碍 | ⚠️ P2 | 交互态均有 `aria-pressed`；缺：取色器/滑杆/URL 输入/文件输入的程序化 label（`aria-label`/`<label>` 关联）、焦点样式。建议后续批次补齐，本期不动 |
| 边界输入 | ✅ 通过 | opacity clamp 0~0.9、URL 长度 2048、family/scheme/fit/fog/kind 白名单均已在 normalizePrefs 兜底；accent 校验本期补齐 |

---

## 3. 问题清单与严重级（修复状态标注）

### P0（必修，全部已修复 ✅）

| # | 问题 | 修复 |
|---|---|---|
| P0-1 | 设置面板 store 不是 DefineStore handle（无 `create()`），`resolveStore` 渲染即崩，面板显示不出来；且 store 无写入通道 | `src/client.js`：`defineStore({init, actions})`；`inject(actions)` 绑定 bound 并推送当前态（完全复刻 ui-theme AppearanceRow 样板，实测其契约）；`scripts/build-client.mjs` SEED_MODULES 加 `@deepseek-ai/dsh-client-runtime/client`；verify 断言 `store.create` 形状 |
| P0-2 | `skin-pack.scheme` 与 `ui-theme.preference` 分叉，内置外观面板的修改被陈旧 scheme 覆盖 | `ctx.on('theme/change')` 监听：分叉 → `commit({...prefs, scheme})` 收敛并持久化一次。防环：setScheme 先更新 prefs 再 setTheme；只认 light/dark/system（第三方注册 id 不落库）；同值零操作。实测快照含 `preference`，adopt() 保证外部变更会发 theme/change |

### P1（应修，全部已修复 ✅）

| # | 问题 | 修复 |
|---|---|---|
| P1-1 | 保存失败不真回滚、文案造假；上传后 PUT 失败壁纸回跳 | `rollback(seq)`：GET 服务端真值恢复（prefs/wallpaperUrl/覆盖层/壁纸 DOM/setTheme）+ `error.persist`；GET 不可用回退本地快照；seq 守卫防回滚覆盖新提交 |
| P1-2 | accent 无 hex 校验，脏值写盘输出非法 CSS | `normalizePrefs` + `ACCENT_HEX`（constants.js，零依赖可离线断言）；取色器同步使用该常量 |
| P1-3（新增） | 乱序回包竞态：快连操作后 UI 回拨旧值；boot 校准覆盖用户乐观修改 | `commitSeq` 单调守卫：回包/回滚/校准均只认最新；校准仅在 `commitSeq === bootSeq` 时生效 |
| P1-4（新增） | 错误文案渲染原始 key（显示 "error.persist"） | `SkinSection` 改 `t(error)` |
| P1-5（新增） | 家族名/描述写死 zh，en 界面显示中文 | 补 `family.<id>` / `family.desc.<id>` 双语键，按钮改 `t()` |
| P1-6（新增） | 上传仅信客户端 MIME；响应无 nosniff | Host 加魔数校验（防伪造）与 `X-Content-Type-Options: nosniff`；客户端 `file.type` 空时按扩展名兜底 |

### P2（可缓，本次顺手修了 4 项，其余留档）

| # | 问题 | 处置 |
|---|---|---|
| P2-1 | fog:none 家族底色失效（getTheme().themes 查不到未注册家族） | ✅ 已修：`resolveSchemeColor` 直接读 `FAMILIES[prefs.family][scheme].bg`，顺带消除对 `theme.getTheme()` 的依赖；verify 断言 amber 双配色 rgba 值 |
| P2-2 | parseThemeId 死代码 + DESIGN §6.3 过时 | 实测确认为死代码；**保留**（零成本防御，删不删皆可）；DESIGN 文档未覆盖（按 PLAN 约定保留原样） |
| P2-3 | Host 重复挂载抛错 | ✅ 已修：三处 register 包 try/catch 告警跳过 |
| P2-4 | 壁纸 DOM body 守卫 | ✅ 已修：DOMContentLoaded 一次性重试 |
| P2-5 | 上传成功但 PUT 失败孤儿文件 | 归入 P1-1 回滚覆盖；孤儿文件清理留档（服务端删除需谨慎，本期不做） |
| P2-6 | 多 tab last-write-wins | 接受现状；`settings.update(ns, patch, expectedRevision)` 存在，留作后续增强 |
| P2-7 | readBody 二次写异常 | ✅ 已修：handler catch 守卫 `res.destroyed/writableEnded` |
| P2-8 | 层替换先 dispose 再重调（双 publish） | ✅ 已修：同 source 直接重调（运行时契约保证替换+旧 disposer no-op），单次 publish 无空窗 |
| P2-9 | store.loaded 未用 | 保留（校准完成标记） |
| P2-10 | UI 无「恢复默认」 | 未做（可选增强） |
| P2-11 | 测试补强 | ✅ 已做：新增 store 契约/scheme 同步/PUT 回滚/乱序回包/fog:none/清理断言（见 §5） |

---

## 4. 已直接修改的文件清单

| 文件 | 修改 |
|---|---|
| `src/client.js` | P0-1 store 换 defineStore + inject(actions) 绑定；P0-2 theme/change 收敛；P1-1 真实回滚；P1-3 commitSeq 竞态守卫；P2-1 fog:none 读 FAMILIES；P2-8 替换不再先 dispose；P1-4 `t(error)`；P1-5 家族名 i18n；P1-6 上传 type 兜底；P2-4 body 守卫；清理补删 style 标签；头注更新 seed 例外 |
| `src/shared/settings.js` | P1-2 accent hex 校验（trim + ACCENT_HEX，脏值回落 `''`）；kind:'url' 值保持宽松的注释说明 |
| `src/shared/constants.js` | 新增 `ACCENT_HEX`（零依赖契约常量，供 Host 净化与客户端取色器共用、离线断言） |
| `src/host.js` | P1-6 上传魔数校验 + nosniff；P2-7 catch 守卫；P2-3 三处 register 幂等守卫 |
| `scripts/build-client.mjs` | SEED_MODULES 加 `@deepseek-ai/dsh-client-runtime/client`（与 ui-theme 实际 require 的 specifier 一致） |
| `tests/verify.mjs` | 新增：store 句柄 `create()` 契约、绑定推送、scheme 分叉（含第三方 id 忽略）、PUT 失败回滚、乱序回包守卫、fog:none 家族底色、清理删样式标签、ACCENT_HEX 离线断言；Host 段补 accent 校验断言 |
| `dist/client.js` | 已重建（确定性构建，与 src 一致） |

**未改动**：`docs/DESIGN.md`（按 PLAN 约定保留）、`README.md`、`package.json`、`cordis.patch.yml`、`src/themes/palettes.js`、`src/shared/color.js`、`src/shared/contract.js`（本轮未发现需修项）。

## 5. 验证结果

```
npm run verify  ✅ 全绿
  - 构建冒烟（bundle id / inject 形状 / 无意外外部 require）
  - 调色板 6 定义 × 89 token 全覆盖
  - 契约常量 ACCENT_HEX
  - Host 纯函数（在真实 @deepseek-ai 依赖下运行）：accent 校验 / clamp / 引导脚本
  - 客户端 bundle（vm 垫片）：三层应用 / 签名去重 / store 契约 / scheme 同步 /
    回滚 / 乱序回包 / fog:none / 清理（overrideTokens 共 11 次调用，含全部场景）
dist/client.js 与 src 重建后 md5 一致（确定性构建）
```

## 6. 对 PLAN.md（子agent 1 方案）的修正意见

1. **P0-1 的 SEED_MODULES 写法**：PLAN 写 `@deepseek-ai/dsh-client-runtime`，实测应写 **`@deepseek-ai/dsh-client-runtime/client`**（ui-theme bundle 实际如此 require；loader 对裸名也切片到同一 key，两种写法等价，但与代码 import 保持一致更稳）。
2. **P0-2 补一个守卫**：监听器须限定 `snap.preference ∈ {light,dark,system}`——虽然持久化 schema 限制三值，但 `setTheme` 允许注册主题 id，内存态可能越界（如其他插件注册 'aurora-dark' 并 setTheme）。已实现。
3. **P1-1 补竞态守卫**：回滚的 GET 是异步的，期间若用户又提交，回滚会把新值覆盖——需 seq 守卫（已实现）。
4. **PLAN 遗漏项**：乱序回包竞态（P1-3）、错误文案不翻译（P1-4）、家族名 i18n 写死 zh（P1-5）、上传无魔数校验/nosniff（P1-6）——本次已补齐。
5. **P2-8 建议改判**：PLAN 选「保持现状+注释」；实测同 source 重调即替换、旧 disposer 变 no-op，直接重调更干净（少一次 publish、无空窗），本次已改。
6. **kind:'url' 的 scheme 白名单**：PLAN 未提；评估后**不做持久化层白名单**（会打断 URL 逐字输入），改在消费侧（syncWallpaper）做 http(s) 白名单，脏值不进 CSS 但不清空输入框。

## 7. 仍需真机验证项（离线测不到）

1. 设置面板真实渲染（P0-1 验收：打开 设置→通用→皮肤 无控制台错误、面板可用）。
2. 内置外观面板切深色 → 本面板选中态同步、刷新后仍深色（P0-2）。
3. 上传真实图片（含 file.type 为空的文件）→ 壁纸生效；魔数不符的文件被 415 拒绝。
4. settings.yaml 只读 → 改设置显示「保存失败，已回滚」且界面真实回滚（P1-1）。
5. HMR 重挂载：无重复监听、无残留样式标签、store 重新绑定正常。
6. 与 ui-theme AppearanceRow 并排渲染的排序/样式（order 20 在 order 10 之后）。
