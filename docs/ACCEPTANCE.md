# dsh-skin-pack 验收报告（子agent 4：测试与验收）

> 版本：1.0 ｜ 日期：2025-08-19 ｜ 验收对象：dsh-skin-pack v0.1.0（`src/` + `scripts/` + `tests/` + `dist/`）
> 方法：先通读 `docs/PLAN.md`、`docs/REVIEW.md`、`docs/DESIGN.md` 与全部代码、既有 `tests/verify.mjs`；再按本任务清单补充测试（边界输入 / 打包器约束 / 覆盖层 / 壁纸 DOM / Host 路由级 / 注入转义）；最后运行 `npm run verify`（构建冒烟 + 全部测试）并按 `docs/DESIGN.md` §11 验收标准逐项核对（离线可验项）。
>
> 结论：**离线验证全绿，交付「完整可用功能」**；全部验收标准中 1 项完全通过、6 项离线可验部分通过（逻辑面 ✅、真实 dsh 运行面需真机），详见 §1。

---

## 1. 验收标准逐项核对（docs/DESIGN.md §11）

| # | 验收标准 | 结论 | 离线核验依据 |
|---|---|---|---|
| 1 | `dsh plugin --profile web add "file:…"` 后重启即生效，无需手改配置 | **部分通过（离线）** | 声明面 ✅：`package.json` 的 `dsh.bundle.patch: ./cordis.patch.yml`、`cordis.patch.yml` 的 `insert` 皮肤行、`dsh.client`（platform/immediately/inject 图依赖边）与 `exports["./client"]` 均存在且与 DESIGN §4 一致；「安装→bundle reconcile→重启→面板生效」链路需真机执行 |
| 2 | 3 家族 × 浅/深/跟随系统均可选；与内置 Appearance 切换互不打架 | **部分通过（离线）** | 离线 ✅：家族/配色白名单（FAMILY_IDS、light/dark/system）、scheme 双写防环（先 commit 再 setTheme）、`theme/change` 分叉闭环（分叉→**恰好一次** PUT 收敛；同值/第三方注册主题 id 零操作）；内置外观面板的真实互操作需真机（REVIEW §7.2） |
| 3 | 强调色自定义生效，暗色模式可读 | **部分通过（离线）** | 离线 ✅：`ACCENT_HEX` 校验（脏值回落家族默认）、`accentOverrideTokens` 输出 17 个品牌系 token 双值对、暗色填充类 `lighten(0.12)` 提亮（verify 断言）；「暗色视觉可读」需真机 |
| 4 | 壁纸 URL/上传均可用；透出强度 0~90%；雾色四种模式正确；设置面板本身始终不透明可读 | **部分通过（离线）** | 离线 ✅：上传路由（content-type 白名单 415 / 魔数不符 415 / 空 body 400 / 成功落盘 + 回读 + nosniff + immutable）、客户端上传成功/失败路径、DOM 层 kind（none/url/upload）与 fit（cover/contain/stretch）切换、URL 引号转义、透出强度 clamp 0~0.9、雾色四模式（fog:none 取家族底色）、面板类 token（bg-layer-2/3、overlay、menu、tooltip、toast）**不在**壁纸覆盖集内（保持不透明）；真实视觉呈现需真机 |
| 5 | 重启后全部偏好恢复；卸载后恢复默认主题、无残留覆盖层 | **部分通过（离线）** | 离线 ✅：PUT/GET 持久化闭环（净化后落 `skin-pack` 分节、回包对齐）、PUT 失败真实回滚（GET 服务端真值 / 本地快照兜底）、清理 effect（移除三层覆盖 + 壁纸 DOM + 样式标签，调用两次幂等）；进程级「重启恢复」需真机 |
| 6 | `node scripts/build-client.mjs --check && node tests/verify.mjs` 全绿 | **通过 ✅** | `npm run verify` 实测全绿（见 §3）——含构建冒烟（bundle id / inject 形状 / 无意外外部依赖） |
| 7 | 页面无控制台报错；`theme/change` 无重入风暴（连续操作无性能劣化） | **部分通过（离线）** | 离线 ✅：签名去重（同值零重建；每层每次变更**恰好一次** `overrideTokens`，多动作序列核验）、同 source 替换不先 dispose（单次 publish 无空窗）、乱序回包守卫（旧回包不覆盖新提交）；「真实浏览器无控制台报错」需真机 |

> 说明：无一项「不通过」；「离线不可验」与「需真机」等价表述为**部分通过（离线）**，原因均为本机无 pnpm / 网络受限 / 未运行真实 `dsh web` 实例，机制面已全部由测试覆盖，仅剩安装/渲染/视觉/进程级行为需真机确认（见 §4、§6）。

---

## 2. 测试覆盖清单（本轮新增，全部追加到 tests/verify.mjs）

| 类别 | 用例 | 断言要点 |
|---|---|---|
| **边界输入 normalizePrefs** | `null / undefined / 'x' / 42 / [] / true / ()=>{}` | 全部回落完整默认形状，不抛错 |
| | 非法 `family`/`scheme`/`kind`/`fit`/`fog` | 各自回落默认（aurora / system / none / cover / auto） |
| | `accent`：`'#GGGGGG'`、`123`、`'#12345'`、注入式 `"><script>` | 一律回落 `''`；`#12ab34` / 大写 / 首尾空白合法保留 |
| | `opacity`：`NaN`、`±Infinity`、`'0.5'`、`-1`、`0.95` | 非有限数/字符串回落默认；越界 clamp 到 0 / 0.9 |
| | `value` 3000 字符 | 截断到 2048 |
| | 入参不被修改、返回新对象 | 纯函数性 |
| **Host 路由级**（真实 `@deepseek-ai` 依赖下，fake ctx 捕获 handler 驱动） | GET/PUT `/prefs` | 空 settings → 规范化默认；PUT 脏值 → 净化后 200 且 `settings.update` 收到净化值；无效 JSON → 400 |
| | POST `/wallpaper` | `text/plain` → 415；声明 png 但魔数不符 → 415；空 body → 400；合法 PNG → 200 + 落盘 + 回读字节一致 + `nosniff` + `immutable` |
| | GET `/wallpaper/<id>` | 非法 id（`bad%22id`）→ 400；字面 `..` / 编码穿越 `%2e%2e%2fsecret` → 404；不存在 → 404；未知子路径 → 404 |
| **注入转义** | `buildBootScript` 含 `</script><script>alert(1)</script>` 的 value | payload 中 `<` 全部转义为 `\u003c`；全脚本仅包裹标签出现一次 `<script>` / `</script>`；注入式 accent 被净化；themePref light/dark/缺失/未知 id 四态推导正确 |
| | `resolveWallpaperUrl` | `javascript:` → null（消费侧白名单）；https 透传；非法上传 id → null；合法 id → 托管 URL；kind none → null |
| **打包器约束** | 非 seed 外部 import（临时往 `src/client.js` 注入 `import … from 'not-a-seed-package'` 后构建） | 构建必须失败且报「不在 seed 白名单内」；用例后**已还原**并重建 `dist`（`src` 无残留、`dist` 确定性一致） |
| **覆盖层** | 三层同 source 替换（family aurora→amber） | 恰好一次 `overrideTokens`，且**不先调旧 disposer**（单次 publish 无空窗） |
| | dispose 幂等 | accent 清空走 dispose 不重建；重复清空/重复卸载清理两次均不抛、无残留 |
| | 签名去重 / 多动作序列 | 同值零重建；family+accent+wallpaper 连续提交：家族1 + 壁纸2（签名含 family，fog:none 依赖家族底色）+ 强调色1 = 恰 4 次，与变更序列一一对应 |
| **壁纸 DOM** | kind 切换 none/url/upload | display 显隐正确；upload 用托管 URL 写入背景 |
| | fit 切换 | className `cover/contain/stretch` 三态 |
| | URL 含双引号 | `backgroundImage` 内 `\"` 转义，CSS 不破 |
| | `javascript:` URL | 消费侧白名单：不进 CSS、不清空输入（prefs 保留逐字值） |
| **上传（客户端）** | 不支持类型（`evil.txt`，type 空） | fetch 前拒绝 → `error.upload`、壁纸来源/URL 不变、不发 PUT |
| | 合法 png | kind → upload、value → 文件 id、wallpaperUrl → 托管 URL、DOM 显示、PUT 持久化 |
| **继承既有** | 调色板 6 定义 × 89 token / store 契约（`create()`）/ scheme 分叉 / PUT 回滚 / 乱序回包 / fog:none / 卸载清理 / 脏引导本地净化 | 全部保留并继续通过 |

---

## 3. `npm run verify` 结果

```
> node scripts/build-client.mjs --check && node tests/verify.mjs

smoke OK: id=dsh-skin-pack inject=[slots, locale, theme]
built …/dist/client.js
✓ 调色板：6 定义 × 89 token，覆盖层双值对正确
✓ 契约常量：ACCENT_HEX / themeId
✓ normalizePrefs 边界：null/非对象/非法 family/scheme/accent/kind/fit/fog/opacity(±∞/NaN/字符串/clamp)/value 截断 全部回落默认
✓ Host 路由：/prefs 读写净化 / 400 JSON / 415 类型+魔数 / 上传落盘+nosniff / 非法 id 400 / 穿越与未知路由 404
✓ Host 纯函数：id 解析 / 路径 / 规整（含 accent 校验）/ 引导脚本 / 边界输入 / 注入转义 / 路由级
✓ 客户端 bundle：三层同 source 替换（不先 dispose）/ dispose 幂等 / 多动作去重 / 壁纸 kind+fit 切换 / URL 引号转义 / javascript: 白名单 / 上传拒绝与成功 全部通过
✓ 打包器约束：非 seed 外部 import 构建报错（临时用例已还原，dist 已重建）
✓ 客户端 bundle：store 契约/scheme 同步/回滚/竞态/fog:none/去重/dispose/清理/脏引导净化 全部通过（overrideTokens 共调用 16 次）

全部验证通过 ✅
```

- `dist/client.js` 与 `src/` 确定性构建一致（连续两次构建 md5 相同）；verify 末尾的打包器用例还原后再次 `--check` 重建，确保 `dist/client.js` 为最新产物。
- Host 路由级测试依赖 `@deepseek-ai/dsh-settings`、`@deepseek-ai/schemastery` 可解析；无依赖环境该段自动跳过（其余零依赖段仍全量运行）。

---

## 4. 已知限制（离线不可验 / 需真机）

1. **未能真实 dsh web 安装运行**：本机无 pnpm、网络受限、未启动 `dsh web` 实例 → 「安装 → bundle reconcile → 重启 → 设置面板渲染」整条链路未实测（对应 DESIGN §11 第 1、7 条）。
2. **E2E 未执行**：DESIGN §9.3 建议的 puppeteer 驱动真浏览器 E2E 需用户在有 dsh 实例的机器上执行。
3. **需真机手测项**（源自 REVIEW §7，离线测不到）：
   - 设置面板真实渲染：打开 设置→通用→皮肤 无控制台错误、面板可用（P0-1 验收）；
   - 内置「外观」面板切深色 → 皮肤面板选中态同步、刷新后仍深色（P0-2）；
   - 真实上传图片（含 `file.type` 为空的文件）→ 壁纸生效；魔数不符的文件被 415 拒绝；
   - `settings.yaml` 置只读 → 改设置显示「保存失败，已回滚」且界面真实回滚（P1-1）；
   - HMR 重挂载：无重复监听、无残留样式标签、store 重新绑定正常；
   - 与 ui-theme AppearanceRow 并排渲染的排序/样式（order 20 在 order 10 之后）；
   - 「暗色下强调色可读」「雾色四模式色感」「面板本身不透明」等视觉项。
4. **多 tab 并发写**：last-write-wins，无 `expectedRevision` 冲突保护（PLAN P2-6，已文档化，非本期范围）。
5. **UI 无障碍**：取色器/滑杆/URL/文件输入的程序化 label 与焦点样式为 P2 遗留（REVIEW §2.5）。
6. **孤儿壁纸文件**：上传成功但 PUT 失败时不删除已落盘文件（P2-5 留档，服务端删除需谨慎）。

---

## 5. 交付物清单

| 交付物 | 说明 |
|---|---|
| `src/`（host.js / client.js / shared/{constants,color,settings,contract}.js / themes/palettes.js） | 双半插件源码（Host 路由 + 浏览器三层覆盖与设置 UI） |
| `scripts/build-client.mjs` | 零依赖迷你打包器（seed 白名单强制报错） |
| `tests/verify.mjs` | 离线验证（本轮扩充：边界输入 / Host 路由级 / 注入转义 / 覆盖层替换与 dispose / 壁纸 DOM / 上传 / 打包器约束） |
| `dist/client.js` | 最新构建产物（确定性构建，与 `src/` 同步，安装即用） |
| `docs/DESIGN.md` / `docs/PLAN.md` / `docs/REVIEW.md` | 设计 / 实施方案 / 审核报告（既有，未改动） |
| `docs/ACCEPTANCE.md` | 本轮新增：本验收报告 |

---

## 6. 真机安装验收步骤（给用户）

```bash
# 1. 构建（零依赖，Node 内置即可；或直接用已提交的 dist/client.js）
cd /path/to/dsh-skin-pack && npm run build

# 2. 安装进 web profile（包声明 dsh.bundle.patch，无需手改任何配置文件）
dsh plugin --profile web add "file:/path/to/dsh-skin-pack"

# 3. 重启
dsh web
```

打开 **设置 → 通用 → 皮肤**，逐项手测并打勾：

- [ ] **面板渲染**：皮肤卡片正常显示，浏览器控制台无任何报错（P0-1 验收）
- [ ] **主题家族**：极光 / 琥珀 / 墨玉 三选一，切换即时生效，刷新不闪白
- [ ] **配色模式**：浅色 / 深色 / 跟随系统三选一生效；去内置「外观」面板切深色 → 皮肤面板选中态同步，刷新后仍为深色（P0-2 验收）
- [ ] **强调色**：预设 / 自定义取色器生效；深色模式下文字清晰可读
- [ ] **壁纸 URL**：粘贴 https 图片链接 → 生效；粘贴 `javascript:` 等脏值 → 不显示、不报错、输入框内容保留
- [ ] **壁纸上传**：上传 png/jpeg/webp/gif → 生效；把一个 txt 改名 .png 上传 → 提示上传失败且当前壁纸不变；`file.type` 为空的本地图片 → 仍可上传
- [ ] **填充与强度**：铺满/适应/拉伸三态生效；透出强度 0~90% 滑杆，拖到 0 壁纸消失
- [ ] **雾色**：自动/浅色/深色/无 四种色感正确（「无」应透出当前家族底色）
- [ ] **持久化**：重启 `dsh web` → 全部偏好恢复，首帧即皮肤（无闪白）
- [ ] **失败回滚**：把 `$DSH_HOME/settings.yaml` 置只读 → 改任一设置 → 界面显示「保存失败，已回滚」且视觉回滚到原值（P1-1 验收）
- [ ] **无重入风暴**：连续快速切换家族/强调色/壁纸多次 → 无值回拨、无明显卡顿
- [ ] **卸载**：`dsh plugin --profile web remove dsh-skin-pack` → 恢复默认主题、无残留壁纸层；`$DSH_HOME/skin-pack/` 下的壁纸文件可手动清理

---

## 7. 阶段交付摘要

- **测试覆盖清单**：见 §2 —— 边界输入（normalizePrefs 全字段脏值）、Host 路由级（prefs 净化/上传 415+魔数/非法 id 400/穿越 404）、注入转义（`<` → `\u003c`、javascript: 消费侧白名单）、打包器约束（非 seed import 构建报错，临时用例已还原）、覆盖层（三层同 source 替换不先 dispose、dispose 幂等、签名去重多动作序列）、壁纸 DOM（kind/fit/URL 引号）、上传（客户端拒绝与成功）全部断言通过。
- **npm run verify 结果**：**全绿 ✅**（构建冒烟 + 调色板 + 契约常量 + Host 纯函数/路由 + 客户端 bundle + 打包器约束），`dist/client.js` 为最新确定性构建产物。
- **验收结论**：DESIGN §11 七项验收标准无「不通过」；1 项完全通过（离线验证命令全绿），6 项「部分通过（离线）」——机制与逻辑面全部经测试核验，剩余仅为真实 dsh 环境（安装/渲染/视觉/进程级行为）需真机确认。
- **已知限制**：本机无 pnpm 且网络受限，未能在真实 dsh web 中安装运行；E2E 与 §4.3 的 6 项真机手测需用户在真机执行（步骤见 §6）。
