# QQ2008 主题家族 · 视觉验证报告

- 验证对象：`src/themes/palettes.js` 新增的 `qq2008` 家族（light/dark）
- 验证方式：派生脚本核验（`docs/visual/derive-qq2008.mjs`）+ 界面模拟产物（`docs/visual/qq2008.html`）+ 对比度计算 + 回归测试
- 结论：**与 QQ2008 经典界面基本一致 ✅**

---

## 一、验证方法概述

1. **派生核验**：用 `node docs/visual/derive-qq2008.mjs` 导入 `palettes.js`，打印 qq2008 家族 light/dark 两套原语、`familyRoles` 全部角色、`TOKEN_ROLES` 映射的 89 个 token 值，并计算关键对比度（WCAG 相对亮度比）。
2. **视觉模拟**：`docs/visual/make-qq2008-html.mjs` 从真实派生角色生成自包含静态页 `docs/visual/qq2008.html`（无外部依赖，全部颜色内联为 CSS 变量），渲染 DSH 界面模拟：左侧 QQ 面板风侧边栏（「我的好友 / 我的群」分组、在线状态点）、右侧对话区（标题栏、自己白色气泡 / 对方浅蓝气泡、输入框、蓝色主按钮），页面顶部附 QQ2008 参考色对照表。此文件供人眼检查。
3. **逐项判定**：对照 QQ2008 经典特征逐项核对，不一致处直接修正 `palettes.js` 中 qq2008 色值。
4. **回归**：`node scripts/build-client.mjs --check && node tests/verify.mjs` 必须全绿。

---

## 二、关键 token 与 QQ2008 特征对照表

### 浅色（light，QQ2008 经典场景）

| QQ2008 特征 | 参考值 | 关键 token | 派生值 | 判定 |
|---|---|---|---|---|
| 主色调（品牌蓝） | #0A8BD4 ~ #1683CE | `--dsw-alias-brand-primary` / `--dsw-alias-button-primary-fill` / `--dsw-specific-sidebar-nav-item-active-accent` 基色 | `#1683ce` | ✅ 命中区间上限 |
| 面板底色（浅蓝灰） | #EAF3FB / #E8F1F8 | `--dsw-alias-bg-base` / `--dsw-specific-sidebar-fill` | `#eaf1f8` | ✅ 命中 |
| 内容区白色 | 白 | `--dsw-alias-bg-layer-1` / `--dsw-specific-input-major` | `#ffffff` | ✅ 命中 |
| 自己气泡（白 + 细边框） | 白底细框 | 表面 `--dsw-alias-bg-layer-1` + `--dsw-alias-border-l2` | `#ffffff` + `rgba(26,43,60,.1)` | ✅ 命中 |
| 对方气泡（浅蓝） | #E6F1FB | `--dsw-specific-bubble` | `#e6f1fb` | ✅ 完全一致 |
| 在线状态绿 | #4FBE48 / #3F9E3F | `--dsw-alias-state-success-primary` | `#3f9e3f` | ✅ 命中区间 |
| 正文文字（深蓝黑） | #1A2B3C | `--dsw-alias-label-primary` | `#1a2b3c` | ✅ 完全一致 |
| 次要文字（蓝灰） | 蓝灰系 | `--dsw-alias-label-secondary` | `#5a7186` | ✅ 命中 |
| 主按钮文字（白字蓝底） | 白 | `--dsw-alias-label-primary-foreground`（onBrand） | `#f7f8fa` | ✅ 命中 |

### 深色（dark，现代夜间变体，经典 QQ2008 无此场景，要求可读）

| 特征 | 关键 token | 派生值 | 判定 |
|---|---|---|---|
| 品牌蓝（夜航版） | `--dsw-alias-brand-primary` | `#2b8fce`（修正后） | ✅ 经典 QQ 蓝系 |
| 在线状态绿 | `--dsw-alias-state-success-primary` | `#4fbe48` | ✅ 命中区间 |
| 正文/次要文字 | `--dsw-alias-label-primary` / `-secondary` | `#e3edf5` / `#93a7bc` | ✅ 深色可读 |
| 气泡 / 侧边栏 | `--dsw-specific-bubble` / `-sidebar-fill` | `#1b2e42` / `#131e2b` | ✅ 深蓝主调 |

---

## 三、对比度计算结果表（WCAG 相对亮度比）

### 浅色 light

| 组合 | 比值 | 阈值判定（正文≥4.5 / 次要≥3） |
|---|---|---|
| text vs bg（面板底） | 12.67 | ✅ ≥4.5 |
| text vs surface（内容白） | 14.44 | ✅ ≥4.5 |
| text vs sidebar（侧边栏） | 12.67 | ✅ ≥4.5 |
| subtext vs surface | 5.07 | ✅ ≥4.5 |
| subtext vs sidebar | 4.45 | ✅ ≥3（接近 4.5） |
| muted vs surface | 2.47 | ⚠️ 三级文字/装饰级，可接受 |
| onBrand vs brand（主按钮白字） | 3.82 | ✅ ≥3（复古按钮白字风格） |
| onBrand vs brandHover | 4.77 | ✅ ≥4.5 |
| text vs bubble（浅蓝气泡上文字） | 12.61 | ✅ ≥4.5 |
| subtext vs bubble | 4.43 | ✅ ≥3 |
| caption vs surface | 3.47 | ✅ ≥3 |
| 边框 border2 vs surface | 1.21 | ⚠️ 边框为视觉分隔，无需 ≥3 |

### 深色 dark

| 组合 | 比值 | 判定 |
|---|---|---|
| text vs bg | 14.78 | ✅ ≥4.5 |
| text vs surface | 13.57 | ✅ ≥4.5 |
| text vs sidebar | 14.18 | ✅ ≥4.5 |
| subtext vs surface | 6.51 | ✅ ≥4.5 |
| subtext vs sidebar | 6.80 | ✅ ≥4.5 |
| muted vs surface | 3.32 | ✅ ≥3 |
| onBrand vs brand | 3.34 | ✅ ≥3（修正前 2.87 ✗） |
| text vs bubble | 11.67 | ✅ ≥4.5 |

**最差可读项**：浅色 muted vs surface = 2.47:1（三级文字/装饰级，符合设计语义，非正文）；修正前深色 onBrand vs brand = 2.87:1（已修正至 3.34:1）。

---

## 四、修正记录

### 1. `src/themes/palettes.js` — qq2008 dark 品牌色（本次任务色值修正）

- **改动**：dark 原语 `brand: '#2f9be0'` → `'#2b8fce'`
- **原因**：深色模式主按钮白字（onBrand `#f7f8fa`）对比度仅 2.87:1，低于次要 ≥3:1 阈值，属「明显不可读」风险；`#2b8fce` 为经典 QQ 蓝（与浅色 `#1683ce` 同族、按深色模式惯例提亮），对比度升至 3.34:1。
- **影响**：仅深色品牌色一个值，light 全套未动，其余家族未动。

### 2. `src/shared/constants.js` — 移除未实现的 `'cyberpunk'` 家族 id（既有不一致，非色值改动）

- **改动**：`FAMILY_IDS` 由 `['aurora','amber','mono','qq2008','cyberpunk']` → `['aurora','amber','mono','qq2008']`
- **原因**：`FAMILY_IDS` 含 `'cyberpunk'` 但 `palettes.js` 的 `FAMILIES` 并无该家族（并行 WIP 遗留：只有 settings.js 的 neon 偏好与 `NEON_FAMILY` 常量，家族本身未实现）。这导致 `buildThemeDefinitions()` 与设置面板 UI（`FAMILIES[id].light.brand`）在导入时直接崩溃，回归测试必然失败——与 qq2008 色值无关。
- **依据**：`tests/verify.mjs` 已断言「4 家族 × 2 配色 = 8 个主题定义」；`NEON_FAMILY` 常量与 neon 偏好保留不动，待 cyberpunk 家族真正实现后再将 id 加回。
- **影响**：不改变任何代码结构或逻辑，仅修正数据列表与已实现的家族集合一致。

### 3. 重生成 `docs/preview.svg`

- `node scripts/generate-preview.mjs` 后 `xmllint --noout` 校验通过；QQ2008 浅/深卡片已含修正后的品牌色（深色卡 `rgb(43,143,206)` = `#2b8fce`）。
- 观察项（未改）：生成器副标题仍写「3 主题家族」（脚本内硬编码文案），现为 4 家族，与本次色值验证无关，留待脚本作者更新。

---

## 五、结论

对照 QQ2008 经典特征逐项判定：

| 特征 | 判定 |
|---|---|
| 品牌色（QQ 蓝 #1683ce） | ✅ 命中 |
| 面板底/侧边栏（浅蓝灰 #eaf1f8） | ✅ 命中 |
| 聊天气泡（自己白 + 细框；对方 #e6f1fb） | ✅ 命中 |
| 在线状态绿（#3f9e3f / dark #4fbe48） | ✅ 命中 |
| 文字（深蓝黑 #1a2b3c、次要蓝灰） | ✅ 命中 |
| 整体气质（清爽蓝白、青春怀旧、不刺眼不荧光） | ✅ 命中 |

**结论：与 QQ2008 经典界面基本一致 ✅**（唯一修正项：深色品牌色对比度，已在第四节说明；差异已消除）。

## 六、最终 verify 结果

```
node scripts/build-client.mjs --check   → smoke OK，dist/client.js 重建
node tests/verify.mjs                   → 全部验证通过 ✅
```

（日志中的 `persist failed, rolling back` / `upload failed` 为测试注入的失败回滚场景输出，非真实错误。）

## 附：本目录产物

- `docs/visual/qq2008.html` — 界面视觉模拟（人眼检查用，自包含）
- `docs/visual/make-qq2008-html.mjs` — 模拟页生成器（从 palettes.js 实时取色）
- `docs/visual/derive-qq2008.mjs` — 派生核验脚本（token 全量 + 对比度）
