# 天阙2026 · 《云阙行》第一章《南溟入阙》

一个基于 **Three.js r170** 的离线第一人称纯步行体验：在层峦叠嶂的云海之上，沿约 **3.85 km** 游线漫步一小时，远观中式天宫巨构。写实动漫风 / 概念原画渲染，非照片写实。

> **体验形态**：纯步行远观奇观 —— 无画质分档、无拍照打卡点、无任务收集、无游戏性、全程无打断弹窗。
> **垂直铁律**：天宫无陆地地面，从任何栏杆 / 长桥 / 长廊 / 观台向下俯瞰，皆是层峦叠嶂的立体云峰、云谷与深渊云壑，巨柱与浮崖根部直没深云不见底。

---

## 一、在另一台电脑上 5 分钟跑起来

### 1. 克隆后安装与构建
```powershell
# 需要 Node.js（建议 v18+，已在 v22 验证）
npm install
npm run build        # 产出 dist/game.js（约 780 KB 的离线单文件）
```

### 2. 运行（两种方式）
- **离线双击**：直接双击 `index.html`（`file://` 协议）即可运行，**运行时零网络请求**。所有纹理 / 数据均内嵌进 `dist/game.js`。
- **本地服务**：`npx serve .` 或 `python -m http.server` 后浏览器打开，便于调试。

### 3. 操作
- 点击进入 → 鼠标观察，`W A S D` 移动，`Shift` 轻快行进（常速 1.45 m/s，轻快约 2.8 m/s）。
- `H` 键：显隐极简景段题名与进度提示（默认近乎无 HUD）。

---

## 二、开发要点

### 目录结构
```
src/
  main.js            入口：场景组装、主循环、HUD、开发验收接口 window.__tour
  core/
    route.js         20 控制点 P0–P19 → 圆角折线 → 1m 重采样；8 景段里程；走廊半宽
    grade.js         限定色稿系统：8 时辰关键帧沿里程无缝插值（晨雾→暮夜）
    player.js        纯步行控制器（走廊约束、平滑贴地）
    math.js          确定性随机、lerp/clamp/smoothstep/fbm
  render/
    clouds.js        三层立体云海（主云海 / 中层叠嶂 / 深渊云壑 + 缠腰云絮）
    painterly.js     双色温厚涂着色材质（写实动漫风核心）
    glsl.js          共享 GLSL：噪声 / 阴影 / 空气透视 / 厚涂光照
    grade 后期 post.js  哑光柔焦 + 冷暖分离 + 画布纸纹 + 克制 bloom
    sky.js / shadow.js
  world/
    chapter1.js      第一章按 8 景段分 Chunk 的几何构建
    kit.js           步道/栏杆/廊顶/巨柱/石灯/古松/人物/殿宇构件
    roof.js          举折/翼角起翘屋面 LOD
    vista.js         远景巨构剪影画片（玩家永不走近，面数近零）
design/              已审定总平面与第一章蓝图（SVG+PNG+MASTER_PLAN.md）
tools/               无头 Edge 截图、视频抽帧、诊断脚本
shots_v4/            当前视觉验收基准（14 张对照图，进库供多机对照）
```

### 构建与验收
```powershell
npm run build                            # esbuild 打包 dist/game.js
node tools/shot.mjs shots_out 1280 720   # 无头 Edge 截 14 张对照图 + 三角面/drawcall 统计
```
- 截图工具使用本机 Edge + puppeteer-core + SwiftShader（无需独立显卡即可跑，但 FPS 不代表真实显卡性能）。
- 验收目标：主通道三角面 `< 500K`、draw calls `< 80`、控制台零报错。

### Windows 本机环境备忘（重要）
- 本机 `node`/`npm` 可能不在 PATH，执行前先：
  ```powershell
  $env:PATH="C:/Users/<你的用户名>/.workbuddy/binaries/node/versions/22.23.4-6;$env:PATH"
  ```
  （不同机器用户名/路径不同；若自行安装 Node 到系统 PATH 则无需此步。）
- PowerShell 下用 **`npm.cmd`** 而非 `npm`（避免脚本执行策略拦截）。

---

## 三、设计文档（先看这些再改代码）

| 文档 | 内容 |
|---|---|
| `design/MASTER_PLAN.md` | 全天宫四章总规划：坐标、高程、20 控制点、8 景段、三层云嶂 |
| `design/master_plan.png` / `chapter1_route.png` | 总平面与第一章平面+纵断面蓝图 |
| `HANDOFF_CH1.md` | 当前阶段交接书：视觉规则、实施路线、验收闸门 |
| `CREDITS.md` | 第三方 CC0 资产署名 |

---

## 四、从源码重建的说明

本仓库为**源码纯净库**：`node_modules/`、`dist/`、历史调试截图与 `_archive/` 旧资产均不入库。
- 克隆后 `npm install` 即可恢复全部依赖（见 `package.json` / `package-lock.json`）。
- `dist/game.js` 由 `npm run build` 一键重建。
- 视觉回归对照基准保留在 `shots_v4/`（14 张），其余历史轮次截图已被 `.gitignore` 排除。
