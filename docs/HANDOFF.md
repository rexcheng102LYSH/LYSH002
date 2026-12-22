# 《wasteland》(LYSH001) 跨窗口进度交接单

> **更新日期**：2026-12-20  
> **用途**：供新聊天窗口的哈基米 **3 秒快速接班**，避免在超长老窗口中积累上下文噪音与额度浪费。  
> **维护约定**：每个里程碑完成或准备切换新窗口时更新本文件，始终保持简洁。

---

## 一、当前阶段与 Git 状态快照
- **当前阶段**：**`v0.1.0-alpha.1`（第一个正式测试版）已完成封版并推送至 `LYSH002`**，即将开启新窗口进入 **Phase 1（策划扩充：更多卡牌 / 怪物 / 遗物 / 事件 / 手感打磨）**。
- **版本基线**：`v0.1.0-alpha.1`（对比初始毛胚提交 `04ee7a8` 完成了正式命名 `wasteland`、跨 AI 统一调度规范、长期记忆档案、Git 安全回滚升级与 Electron 离线 `.exe` 桌面端打通）。
- **远程仓库**：`origin` → `https://github.com/rexcheng102LYSH/LYSH002.git`（分支 `main`）。
- **隔离确认**：`git config --global` 与全局 `~/.gemini/GEMINI.md` 均未修改，未影响任何其他项目。

---

## 二、已落地且验证通过的模块

| 目录 / 文件 | 职责与现状 |
| :--- | :--- |
| `src/data/` | `constants.ts`、`cards.ts`（10 张初始牌 + Alpha 扩展卡池）、`enemies.ts`、`relics.ts`、`events.ts`、`artManifest.ts` |
| `src/engine/` | `rng.ts`、`types.ts`、`mapGenerator.ts`（20F/60点+约束校验）、`combatEngine.ts`（人犬承伤/护盾代挡/溢出免伤/开枪耗弹）、`shopEngine.ts`（子弹 12–18$/10–20发）、`runEngine.ts` |
| `src/components/` | `TitleScreen.tsx`、`TopBar.tsx`、`MapView.tsx`（弱怪/强怪独立图标）、`CombatView.tsx`（Canvas 沙尘与枪焰粒子）、`CardComponent.tsx`、`RewardView.tsx`、`ShopView.tsx`、`CampfireView.tsx`、`EventView.tsx`、`DeckModal.tsx`、`GitConsoleModal.tsx`（`F9` 呼出） |
| `src/services/` | `audioEngine.ts`（Web Audio 程序化枪声/犬吠/格挡/硬币）、`gitClient.ts` |
| `server/git-service.mjs` | 本地 Git 服务：`Summary/Description/Tag` 快照、`push` 默认防误推锁、回滚差异预览、自动打 `backup/pre-rollback-*` 标签与恢复 |
| `electron/` | `main.cjs`、`preload.cjs`、`steamworks-bridge.cjs`（Steam 封装骨架） |
| `public/assets/art/` | 首批 6 张 Nano Banana 废土风立绘与初始卡画（`.jpg`） |
| `tests/` | `combat.test.ts`（11）、`shop.test.ts`（2）、`mapGenerator.test.ts`（1，1000 种子）、`gitService.test.ts`（2） |

---

## 三、最近一次验证结果
- `npm.cmd run typecheck`：通过（0 报错）
- `npm.cmd test`：**4 个测试文件，16 项用例全部通过**
- `npm.cmd run build`：通过（`base: './'` + 相对美术路径已验证）
- `electron-builder --win dir`：已成功打包 **`release\win-unpacked\wasteland.exe`**（`release/` 已在 `.gitignore` 中忽略，不会污染 Git）

---

## 四、绝对红线（新窗口必守）
1. 官方项目名固定为 **`wasteland`**，严禁擅自改名或另起别名。
2. 严禁修改任何全局 Git 或全局用户配置（不影响其他项目）。
3. 严格执行 **两回合确认制**（第 1 回合只原样展示 `Summary`/`Tag`/中文 `Description` 预览并停手；第 2 回合获 Rexon 再次同意后才执行；**日常 push 不打 tag，仅每个正式版本更新/里程碑时才打 tag**；遇远端冲突绝不擅自 `merge`/`rebase`/`force-push`）。
4. 触发 Antigravity 系统英文权限弹窗前，**先用中文向 Rexon 请示说明**并提示英文按钮含义；`toolSummary` 全中文；内部推理语言不限以保代码质量。
5. 重大架构调整或新模块先与 Rexon 讨论拍板再动手写代码。

---

## 五、下一步候选事项 & 已知注意点
- 确认 [docs/GDD.md](GDD.md) 第五节中的 **3 个边界问题**（手牌/牌库上限、狗未击昏战后是否回满、基础费用）；
- 进入 Phase 1：按 Rexon 策划扩充正式卡牌、怪物、BOSS、遗物与随机事件，并补充 Nano Banana 卡画；
- *(Steam 正式发行版：执行 `npm.cmd run dist:steam` 会剥离前端 `F9` Git 测试面板；后期接 `steamworks.js` 并替换专属应用图标 `.ico`。)*

## 六、新窗口无缝开场口令（直接复制发送即可）
```text
请先阅读 AGENTS.md、docs/GDD.md 和 docs/HANDOFF.md 了解《wasteland》当前状态，遵守所有项目规则。接下来我们继续做：
```
