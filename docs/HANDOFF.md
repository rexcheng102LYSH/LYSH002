# 《wasteland》(LYSH001) 跨窗口进度交接单

> **更新日期**：2026-12-25  
> **用途**：供新聊天窗口的哈基米 **3 秒快速接班**，避免在超长老窗口中积累上下文噪音与额度浪费。  
> **维护约定**：每个里程碑完成或准备切换新窗口时更新本文件，始终保持简洁。

---

## 一、当前阶段与 Git 状态快照
- **上一版本节点**：`v0.1.2-alpha.2`（`a12db31`，已推送至 `LYSH002`；最新正式标签 `v0.1.2-alpha.1` / `09cba68`）。
- **当前版本目标（小更新 `v0.1.3-alpha.1`）**：
  - **2.5D 废土立体微缩剧场 / 战损立牌沙盘**全部 5 阶段已落地（原生 Three.js + 固定 32° 沙盘 + 透明轮廓自动挤出立体立牌 + 0ms 真实穿透弹孔/透光阴影/三道利爪划痕着色器 + 高刚度发后即忘弹簧脉冲 + 并行 3D VFX 池与物理音效 + 零帧重绘 3D-to-2D 投影 HUD 与防重叠伤害飘字 + StS 级 0ms 极速连打与拖拽贝塞尔红箭链 / 点击 / `1-9/0` & `E` 快捷键 + 设置内「快速战斗模式」75ms/敌）。
  - **【开枪+】升级机制改版与占位卡面清理**：`开枪+` 改为仍造成 `66` 点伤害、打出后不进弃牌堆立刻回到手牌（引擎支持 `returnToHand` 关键词与图鉴术语同步）；已移除 `鸣枪震慑`、`复装弹壳`、`速射压锤`、`死亡之眼` 4 张卡的 `card_fire_shot` 占位卡面并改为纯空白画框；【开枪】本体暂时替换为方案 C 变种 4（泼墨黑影手部 × 牛皮纸水墨）过渡卡面，待后续微调定稿。
- **远程仓库**：`origin` → `https://github.com/rexcheng102LYSH/LYSH002.git`（分支 `main`）。
- **隔离确认**：`git config --global` 与全局 `~/.gemini/GEMINI.md` 均未修改，未影响任何其他项目。

---

## 二、已落地且验证通过的模块

| 目录 / 文件 | 职责与现状 |
| :--- | :--- |
| `src/data/` | `constants.ts`、`cards.ts`（10 张初始牌 + Alpha 扩展卡池）、`enemies.ts`、`relics.ts`、`events.ts`、`artManifest.ts`、`standeeManifest.ts`（全角色 + 9 怪立牌配置与 1–3 敌站位表，**零数值变动**） |
| `src/engine/` | `rng.ts`、`types.ts`、`mapGenerator.ts`（20F/60点+约束校验）、`combatEngine.ts`（人犬承伤/护盾代挡/溢出免伤/开枪耗弹；仅向后兼容补充 `CombatEvent` 可选演出字段，**零 React/DOM/Three.js 依赖**）、`shopEngine.ts`、`runEngine.ts`、`saveCodec.ts`（原子存档序列化/水合、房间边界规则与坏档容错） |
| `src/stage3d/` | `dioramaWorld.ts`（固定 32° 相机/18×10 平整走廊沙盘/胡桃木锈铁桌框/后景微缩道具/焦土夕阳与暗锈红背光）、`standeeImpulse.ts`（高刚度 ~140ms 发后即忘弹簧物理）、`standeeGeometry.ts`（Alpha 轮廓提取 + `ExtrudeGeometry` 厚度挤出 / 铆钉铁牌降级）、`standeeMaterial.ts`（`MeshStandardMaterial` + `onBeforeCompile` 穿透弹孔 `discard`、透光 `customDepthMaterial`、余烬冷却、3 道爪痕与闪白）、`fallbackStandeeTexture.ts`（9 怪程序化西部墨线透明剪影立牌，彻底消灭 Emoji）、`standeeActor.ts`、`vfxSystem.ts`（枪口点光/曳光/3D 黄铜弹壳弹跳/弹孔淡烟/碎屑/护盾弧光/护主金色波纹）、`stageEventBridge.ts`（玩家 0ms 并发 + 敌方 160ms/75ms 轻跳步进）、`DioramaStageController.ts`（Raycaster 拾取、ContextLost 恢复与 `dispose()`） |
| `src/codex/` | `glossary.ts`、`codexIndex.ts`、`codexStore.ts`（零副本实时推导 + Vite HMR 体检） |
| `src/components/` | `TitleScreen.tsx`、`TopBar.tsx`、`MapView.tsx`、`CombatView.tsx`（接入 2.5D 沙盘与拖拽/点击/快捷键三重 StS 操作）、`combat/`（`DioramaStageCanvas.tsx`、`ActorHudOverlay.tsx`、`TargetingArrowOverlay.tsx`）、`CardComponent.tsx`、`RewardView.tsx`、`ShopView.tsx`、`CampfireView.tsx`、`EventView.tsx`、`DeckModal.tsx`、`SettingsModal.tsx`（含「快速战斗模式」/ 声音 / 护眼 / 本地存档 / 放弃本局 / 内置 Git 入口）、`codex/`、`GitConsoleModal.tsx`（`F9`） |
| `src/services/` | `saveClient.ts`、`audioEngine.ts`（新增黄铜弹壳叮当、立牌拍地、护主金色波纹与敌方轻跳音效）、`settings.ts`（含 `fastCombatMode` 本地持久化）、`codexProgress.ts`、`gitClient.ts` |
| `src/styles/` | `wasteland.css`（含 2.5D 沙盘、零重绘投影 HUD、防重叠飘字与贝塞尔箭链样式）、`themes.css`（统一「荒原赏金档案柜」全局样式）、`codex.css` |
| `server/git-service.mjs` | 本地 Git 服务（测试版内置，Steam 正式版剥离） |
| `electron/` | `main.cjs`、`preload.cjs`、`save-service.cjs`、`steamworks-bridge.cjs` |
| `public/assets/` | `art/`（首批 6 张 Nano Banana 原画）；`standees/<actorId>.png` 预留透明底 PNG 热替换槽位（放入即自动挤出立体轮廓，零代码修改） |
| `tests/` | `combat.test.ts`（12）、`shop.test.ts`（2）、`codex.test.ts`（5）、`save.test.ts`（9）、`mapGenerator.test.ts`（1，1000 种子）、`gitService.test.ts`（2）、`stage3d.test.ts`（10） |

---

## 三、最近一次验证结果
- `npm.cmd run typecheck`：通过（0 报错）
- `npm.cmd test`：**7 个测试文件，41 项用例全部通过**
- `npm.cmd run build`：通过（`base: './'` + 相对美术路径与 Three.js 打包已验证）
- `npm.cmd run dist:win`：已刷新 **`release\win-unpacked\wasteland.exe`**（`release/` 已在 `.gitignore` 中忽略，不会污染 Git）

---

## 四、绝对红线（新窗口必守）
1. 官方项目名固定为 **`wasteland`**，严禁擅自改名或另起别名。
2. 严禁修改任何全局 Git 或全局用户配置（不影响其他项目）。
3. 严格执行 **两回合确认制**（第 1 回合只原样展示 `Summary`/`Tag`/中文 `Description` 预览并停手；第 2 回合获 Rexon 再次同意后才执行；**日常 push 不打 tag，仅每个正式版本更新/里程碑时才打 tag**；遇远端冲突绝不擅自 `merge`/`rebase`/`force-push`）。
4. 触发 Antigravity 系统英文权限弹窗前，**先用中文向 Rexon 请示说明**并提示英文按钮含义；`toolSummary` 全中文；内部推理语言不限以保代码质量。
5. 重大架构调整或新模块先与 Rexon 讨论拍板再动手写代码。

---

## 五、下一步核心路线与候选事项
- 为女枪手、阿拉斯加与 9 名敌人陆续制作透明底 PNG 放入 `public/assets/standees/<actorId>.png` 零代码热替换升级；
- 确认 [docs/GDD.md](GDD.md) 第五节中的 **3 个边界问题**（手牌/牌库上限、狗未击昏战后是否回满、基础费用）；
- 按 Rexon 策划扩充正式卡牌、怪物、BOSS、遗物与随机事件。

## 六、新窗口无缝开场口令（直接复制发送即可）
```text
请先阅读 AGENTS.md、docs/GDD.md 和 docs/HANDOFF.md 了解《wasteland》当前状态，遵守所有项目规则。接下来我们继续做：
```
