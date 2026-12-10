# 云阙行 · 下一阶段优化交接提示词

> 用法：把本文件**整份**粘贴到一个新会话（或交给另一个模型/工程师）作为任务书。
> 它是自包含的——接手方不需要读之前的对话。

---

## 0. 任务一句话

现有原型《云阙行》已经能跑通（第一人称沿云中栈道步行、8 个观景点、取景拍照、云雾后处理），但**画面不够震撼、粗糙、低精度、且偏动漫画风**。
下一阶段目标：**建筑本身走写实路线（真实材质、真实光影、真实构造细节），氛围保持幻想仙境（云海、赤霞、体积光）**。把"奇观感"做出来。

审美锚点：抖音 UP「栖光」「巨构AI」那类巨构概念图 —— 恢弘尺度、东方仙境意境、云雾光影、飞檐斗拱、远近层次。
**明确排除**：低面数 + 纯色 + flatShading + 强发光 的二次元/卡通渲染感。

---

## 1. 项目现状（事实清单，勿臆测）

- 目录：`E:/Image/tiangong-tour`
- 技术栈：Three.js **r170**（ES Module）+ esbuild 打包成 IIFE，**自写后处理管线**（未用 EffectComposer），全部贴图 Canvas 2D 程序化生成，**运行时零网络请求、零外部资源**
- 入口：`index.html`（含全部 CSS + DOM）→ `<script src="dist/game.js">`
- 构建：`npm run build`（等价 `esbuild src/main.js --bundle --format=iife --outfile=dist/game.js --minify`）
- 验证：`node tools/shot.mjs <输出目录> 1280 720`（puppeteer-core 驱动本机 Edge 无头截图，会依次走完标题页→八景→取景模式→导出 PNG）
- 实测状态：无头 Edge 加载**零报错**；八景、自动导览、取景模式、PNG 导出（约 1.86 MB，带竖排题跋与朱印）全部走通；软件渲染约 20 FPS，**真实显卡未实测**

### 源码结构（共 4478 行）

| 文件 | 行数 | 职责 | 关键导出 |
|---|---|---|---|
| `src/config.js` | 92 | 路线控制点、8 个观景点（含 `look` 目标点与 `fov`）、巨构坐标 | `ROUTE`, `VIEWPOINTS`, `SEA_Y` |
| `src/util.js` | 246 | 确定性随机、Canvas 贴图工具、**按材质键合批的几何收集器**（`mergeGeometries` → 少量 Mesh / InstancedMesh） | `rng`, `canvasTex`, 各类 `*Texture` |
| `src/textures.js` | 280 | 17 个共享材质 + 6 张程序化贴图 | `createMaterials()`, `createMegastructureTextures()` |
| `src/atmosphere.js` | 900 | 共享雾 uniform、雾效注入、天空穹顶、云海、薄云、云雾团、金尘、飞鹤、三档天光预设、**自写后处理**（bright pass / bloom / god rays / ACES / 分离色调 / 暗角 / 颗粒） | `ATMO_U`, `ATMO_GLSL`, `NOISE_GLSL`, `hookAtmosphere`, `createAtmosphere`, `createPost` |
| `src/roof.js` | 149 | 庑殿顶屋面（举折 + 翼角起翘） | `buildRoof({w,d,h,lift,thick,seg,stripe})` |
| `src/world.js` | 544 | 全部巨构：浮岛、汉白玉台基、殿宇、斗拱、长廊、擎天赤柱、天梯、云桥、远景浮岛、松树、人物 | `buildWorld(mats)`, `hall`, `terrace`, `stairs`, `railingLine`, `islandGeo`, `pineGeo`, `addPine`, `addFigure`, `WATERFALLS` |
| `src/route.js` | 236 | 栈道采样、走廊约束、观景点站位、步道/栏杆/石灯/人物/松树 | `buildRouteSamples`, `constrainToRoute`, `vpStand`, `buildRoute(mats)` |
| `src/fx.js` | 51 | 飞瀑着色器 | `createWaterfalls(list, scene)` |
| `src/ui.js` | 452 | 纯 DOM 界面（标题页、HUD、题跋卡片、取景框、暂停菜单、调参面板、触屏） | `createUI(handlers)` |
| `src/audio.js` | 310 | Web Audio 程序化环境音（风声、五声音阶拨弦、磬、快门、脚步） | `createAudio()` |
| `src/main.js` | 644 | 主循环、玩家控制、模式状态机、导览、拍照合成 | — |

### 设计边界（**不可违反**）

1. 玩家**全程不进入任何建筑内部**，不做室内探索；巨构是封闭体量，只作远观奇观。
2. 玩家被约束在栈道走廊内（`constrainToRoute`）。
3. 保持 8 个观景点与既有路线拓扑（可微调 `look` / `fov` / 站位）。
4. 保持单页 HTML + `dist/game.js` 的交付形态，双击 `index.html` 即可运行。

---

## 2. 问题诊断：为什么现在"不震撼、粗糙、低精度、动漫画风"

按"对观感的影响"从大到小排列。**接手方应先复核这些结论，再动手。**

### A. 材质只有颜色，没有物理细节 —— 卡通感第一来源

- `textures.js` 里 17 个材质全是 `MeshStandardMaterial`，**只有 `map`（一张灰度细节图）+ `color`**，
  **完全没有 `normalMap` / `roughnessMap` / `aoMap` / `displacementMap`**。
  结果：表面是"平涂色块"，光影只来自几何法线，缺少粗糙度变化与微凹凸，塑料感重。
- 贴图是"中性灰度细节图，色相交给 `material.color`"——色彩是**均匀的纯色相乘**，没有风化、苔痕、雨渍、烟熏、脏迹。
  写实感恰恰来自这些**不均匀**。
- `rock`（浮岛山体）与 `pineLeaves`（松针）用了 `flatShading: true` —— 低面数硬边，**直接卡通化**。

### B. 几何精度太低 —— "低精度"观感的来源

- `buildRoof` 默认 `seg = 3`：屋面举折曲线只有 3 段采样，**屋面是折面而不是曲面**，檐口起翘生硬。
- 瓦垄**完全靠贴图**（`tileTexture`），没有真实几何；檐口没有瓦当、滴水、椽条、连檐。远看是"贴了瓦纹的斜面"。
- 斗拱 `BRACKET` 是极简 box 组合，没有出挑层次（坐斗 → 翘 → 昂 → 耍头），近看就是几个方块。
- 柱子 `COL = CylinderGeometry(1, 1, 1, 14)`，**14 段**，近景能看到棱；没有柱础、收分、卷杀。
- 人物 `FIGURE` = 袍（8 段圆柱）+ 头 + 髻 + 袖（box）四个 primitive 拼成。**尺度参照物太假，反而暴露场景粗糙。**
- 台基是简单 box + 栏杆，没有须弥座（束腰/上下枭混）、望柱头、栏板、踏跺、御路。
- **没有 LOD 体系**：近景和 2 公里外的巨构用同一精度，导致"细节不敢加、加了又跑不动"。

### C. 光影不成立 —— "不震撼"的核心原因

- **没有任何环境遮蔽（无 SSAO/GTAO）**。檐下、斗拱间、台基转角没有接触暗部，结构"飘"在光里。
- **巨构不投射也不接收阴影**：阴影只覆盖玩家周围 ±90 米（`sun.shadow` 跟随相机），天宫主殿群、擎天赤柱、万柱长廊**全部没有自阴影**。
  一个 1300~2200 米高的柱子没有自阴影，就没有体积感。
- 环境光被调得很高（`hemiIntensity` 已从 0.95 提到 1.7）来救"阴影死黑"，这是**用平光掩盖缺少 AO**——画面因此更平更卡通。
- 后期里还有"轻微抬黑"（`c * 0.97 + 0.022`），进一步压掉暗部层次。

### D. 空气透视与云是"贴"上去的，缺少纵深

- 雾是解析指数雾 + 高度雾（`applyAtmosphere`），不是物理大气散射；远景"退远"层次有限。
- 云海是**单张 30000×30000 平面 + 2 层 fbm**，没有高度、没有体积；`wisps` 是 y+14 的半透明平面。
- 云雾团 `puffs` 是 110 个软 billboard，alpha 仅 0.25~0.6，且**没有"咬"进建筑腰部**——巨构和云是分离的两层，缺少"云雾缠绕巨构"的奇观感。
- 天空是解析渐变 + fbm 卷云；`scene.environment` 由 `PMREMGenerator.fromScene` 从一个简易场景烘焙（强度 0.5）。
  金属材质（`ridge` metalness 0.75、`gold` 0.9）靠这点环境反射，鎏金不够"真"。

### E. 后期偏"二次元发光"

- 泛光 0.55 + 体积光 0.5 + 暖光窗棂 emissive 1.5 + 灯芯 emissive 2.4 + 分离色调 + 抬黑。
  干净色相 + 强发光 + 抬黑 = 典型二次元观感。写实需要：降发光强度、加色差/脏污、保留暗部层次。

---

## 3. 风格目标（写实建筑 × 幻想氛围）

| 维度 | 写实（建筑本体） | 幻想（氛围） |
|---|---|---|
| 材质 | 扫描级 PBR：法线/粗糙度/AO 齐全，有风化与脏迹 | 允许超自然的色温与光比（赤霞金辉） |
| 几何 | 真实构造：举折、出檐、斗拱出挑、瓦当滴水、须弥座 | 尺度超现实（2200 米赤柱、悬浮天宫） |
| 光影 | 物理正确：太阳直射 + 天光 + AO + 自阴影 | 体积光、云隙光、云海反光 |
| 空气 | 物理大气散射 / 空气透视 | 云海翻涌、云雾缠腰、飞瀑成云 |
| 色彩 | 低饱和、有脏、有层次 | 高动态范围：暗部青蓝、亮部暖金 |

**一句话判据**：把截图给一个没看过参考图的人，他应该说"这是实拍/引擎渲染的奇观建筑"，而不是"这是卡通场景"。

---

## 4. 可参照的开源项目与素材（已搜索，附链接与授权）

### 4.1 直接可抄思路的程序化古建项目

| 项目 | 用途 | 授权 |
|---|---|---|
| **[lhlGitHub/threejs-architecture-effects](https://github.com/lhlGitHub/threejs-architecture-effects)** | **最值得先读**。逐构件程序化中国古建：斗拱用 `THREE.Shape` 挤出云形悬臂 + 三层出挑（`bracketBand`）；屋面用幂函数组合出举折与四角起翘（`height*(1-t)^1.75` + x 方向抬升项）；**瓦垄是真实重叠的弧形瓦壳几何**，每片瓦用固定种子微调高度/色相/UV；檐口有圆盘瓦当、滴水板；脊线叠加鞍形瓦片 + 上扬脊兽。整座塔约 13000 个逻辑零件但合批成约 12 个几何体 + 37 张贴图，建造动画全在 GPU。仓库地址：https://github.com/lhlGitHub/threejs-architecture-effects | MIT |
| **[Bill-666code/temple-of-heaven-deepseek-flash](https://github.com/Bill-666code/temple-of-heaven-deepseek-flash)** | 天坛祈年殿全程序化（Vite + TS + Three.js）。**`procgen/canvas.ts` 里有 Sobel 高度图 → 法线贴图烘焙**（正是本项目缺的能力）；22 张程序化贴图（琉璃瓦/彩画/汉白玉/格心）；`building/` 下按构件拆分（Platform / Columns / Dougong / Roof / Finial / Openings）；渲染管线用 **GTAO + ACES + SMAA** | 未核实 |
| **[Keith-CY/linan](https://github.com/Keith-CY/linan)** | 南宋临安 + 西湖。**`src/yingzao/fashi.js` 按《营造法式》实现：材分制（1 材 = 15 分）、举折、出檐、翼角起翘、斗拱逐件、勾闌栏杆**，每个数字都标注了卷次出处。做"有依据的写实"必读。注意：它整体是**水墨风**，只取其建筑生成规则，不取其画风 | 未核实 |
| **[scottstts/threejs-awesome-graphics-agent-skills](https://github.com/scottstts/threejs-awesome-graphics-agent-skills)** | Agent Skill 合集，其中两个直接对口：`skills/threejs-procedural-architecture`（体量文法、立面窗格、材质槽网格编译、确定性变体、程序化城市资产）、`skills/threejs-atmosphere-aerial-perspective`（瑞利/米氏散射、LUT、基于深度的空气透视、大气感知光照）。前者先读 `references/grammar-and-mesh-compiler.md`，后者先读 `references/atmosphere-system-contract.md` | 未核实 |

### 4.2 巨构主题项目（尺度感与镜头语言参照）

| 项目 | 用途 | 授权 |
|---|---|---|
| **[Cryptopiy/Claude-Opus-5.5-Megastructures](https://github.com/Cryptopiy/Claude-Opus-5.5-Megastructures)** | **和本项目形态最接近**：三个第一人称"走在巨构里"的程序化步行游戏（Unity）——竖井 Abyss、环世界 The Ring、太空电梯 Thread。几何/着色器/贴图/音效主要由代码生成。**仓库里 `prompts/` 目录是 AI 用来搭建这些项目的提示词**，值得读一遍学"怎么给模型描述巨构尺度与镜头"。另有 `BLENDER_MCP_GUIDE.md` | 代码 MIT；原创资产 CC BY 4.0（需署名）；第三方资产各自授权 |
| **[kevinYang2025/deepseek-v4.1-1017-blenderAI-modeling](https://github.com/kevinYang2025/deepseek-v4.1-1017-blenderAI-modeling)** | Blender 巨构场景。`scripts/texgen.py` 是**程序化 PBR 贴图生成器**（14 套材质 → 57 张贴图），`scripts/kit.py` 是材质分组的几何 kit，`export_web_glb.py` 可导出 Web 友好的 GLB。若考虑"Blender 离线烘焙 → Web 加载"路线，这是现成模板 | 未核实 |
| **[ANGJustinl/astro-theme-megastruct](https://github.com/ANGJustinl/astro-theme-megastruct)** | 「巨构档案馆」—— 苏联粗野主义三渲二（toon-shaded）三维博客城市。**这是反面参照**：全城 `MeshToonMaterial` + 三阶梯度贴图 + 硬阴影 + 刻意不用 bloom。请对照它，明确我们要往它的**反方向**走 | 未核实 |

### 4.3 写实素材源（CC0，可离线下载后随包分发）

| 来源 | 内容 | 授权 |
|---|---|---|
| **[Poly Haven](https://polyhaven.com)** | 850+ PBR 贴图、990+ HDRI、520+ 模型（岩石/树/石材/木材/金属），1K~8K 可选，**有免费 API（无需 key）**。用它下：岩石/崖壁、石材铺地、木材、灰泥、金属；以及**黄昏/云海 HDRI**（替代当前解析天空 + 简易 PMREM 环境） | **CC0**，无需署名 |
| **[ambientCG](https://ambientcg.com)** | 大量 PBR 材质（多为 CC0），通道齐全（Albedo/Normal/Roughness/Displacement/AO），支持多分辨率 | 多数 CC0（逐项确认） |
| **[cgbookcase](https://www.cgbookcase.com)** / **[3DTextures.me](https://3dtextures.me)** / **[TextureCan](https://www.texturecan.com)** | 补库用 | 逐项确认 |

> **授权纪律**：任何引入的第三方素材必须登记到 `E:/Image/tiangong-tour/CREDITS.md`（名称 / 来源 URL / 授权 / 用途）。
> **离线纪律**：素材必须下载到本地 `assets/` 并随包分发，**运行时不得发起网络请求**（当前项目是零网络依赖，不要破坏它）。
> **体积预算**：贴图优先 1K（远景巨构可用 512 + 平铺），HDRI 用 1K/2K `.hdr`；目标整包 < 60 MB。

### 4.4 物理大气 / 空气透视库

| 库 | 说明 |
|---|---|
| **[@takram/three-atmosphere](https://www.npmjs.com/package/@takram/three-atmosphere)** | 预计算 LUT 的瑞利/米氏散射天空 + `AerialPerspectiveEffect`（深度感知的后处理空气透视）+ `SkyLightProbe`（天光 SH）+ `SunDirectionalLight`（按透射率着色）。**注意：它的 AP Effect 依赖 `postprocessing` 的 EffectComposer，不兼容 three/examples 的那个** |
| **[@pmndrs/sky](https://sky.docs.pmnd.rs/guides/haze)** | `Sky` + `sky.applyHaze(sceneColorNode)`，有 AP LUT 与 raymarch 两种策略。文档明确提醒：haze 要盖在 bloom/AO 之上组合；旧版本（2026-08-09 之前）会吞掉之前合成的内容 |
| **[Vanguard-Map/fogManager.js](https://github.com/jamalrfordii-arch/Vanguard-Map/blob/main/fogManager.js)** | 单文件参考实现：全屏 ray-march 体积雾 + 指数高度雾 + HG 相函数前向散射 + 空气透视。代码可直接读懂借鉴 |

---

## 5. 优化方案：按优先级分 5 批

> **执行顺序即优先级**。每批完成后必须重新截图与当前基线（`screenshots/`）对比，确认是**净提升**再进下一批。
> 不要一次性全改——A~E 五类问题交织，同时动会分不清哪一步有效。

### 批次 P0 —— 材质写实化（收益最大，先做这个）

**目标**：消灭"平涂色块"，让表面有物理细节与不均匀性。

1. **引入真实 PBR 贴图**（首选）：从 Poly Haven / ambientCG 下 CC0 贴图到 `assets/tex/`，每套含 `_diff` / `_nor` / `_rough` / `_ao`（1K），覆盖：
   岩石崖壁（浮岛山体）、汉白玉/石材（台基、铺地）、灰泥/砖墙、木材、朱漆木（柱、额枋）、筒瓦/板瓦、金属。
2. **或：保持程序化，但补全通道**（若坚持零外部资源）：给 `textures.js` 的每张 canvas 贴图加一张**高度图**，用 Sobel 烘出 `normalMap`，并派生 `roughnessMap` / `aoMap`。参照 `temple-of-heaven-deepseek-flash` 的 `procgen/canvas.ts`。
3. **去掉 `rock` / `pineLeaves` 的 `flatShading`**，改用 normalMap + 足够细分。
4. **加 albedo 不均匀性**：风化、苔痕、雨渍、烟熏、边缘磨损。可以在贴图里画，也可以在 `hookAtmosphere` 的 `onBeforeCompile` 里用世界坐标噪声叠加一层脏迹（这样大尺度平铺不重复）。
5. **金属材质必须吃到像样的环境反射**：把 `scene.environment` 从"简易场景 PMREM"换成**一张黄昏 HDRI**（Poly Haven CC0），或用天空穹顶每帧/按预设重新 PMREM。`ridge`(0.75) / `gold`(0.9) 的 metalness 才有意义。
6. 逐个材质复核：把 `emissiveIntensity`（窗棂 1.5、灯芯 2.4）降到写实区间，改用真实光感（窗内暖光 + bloom 阈值控制），而不是"自发光贴图"。

**验收**：任意一张截图放大到 200%，表面能看到法线细节与粗糙度变化；同一材质在大面积上不是一块均匀颜色；岩石与松树不再是硬边多面体。

### 批次 P1 —— 建筑几何精度

**目标**：近看结构经得起推敲，远看轮廓准确。

1. **屋面**：`buildRoof` 的 `seg` 从 3 提到 12~24；举折曲线按《营造法式》或 `linan` 的 `fashi.js` 实现（带出檐、翼角起翘、推山）。
   檐口补齐：**瓦当、滴水、椽条、连檐、封边板（fascia）、屋面底板（soffit）**——屋面要有真实厚度。
   瓦垄：**近景（<200 m）用真实重叠瓦壳几何（instanced）**，远景退回 normalMap 平铺（参照 `threejs-architecture-effects` 的 `roof` 函数）。
2. **斗拱**：从 box 升级为 `THREE.Shape` 挤出云形悬臂 + 三层出挑 + 坐斗/翘/昂/耍头，按面排布（参照 `bracketBand`）。巨构上可用 instancing 控制面数。
3. **柱子**：分段 14 → 24~32；加柱础、收分（上部微收）、卷杀；巨构赤柱加分节、箍带、顶部宝顶。
4. **台基**：须弥座（上下枭混 + 束腰）、望柱头、栏板、踏跺、御路；多级台基之间加栏杆与排水口。
5. **人物**：换掉 4-primitive 假人。方案：程序化更细的剪影（带衣褶轮廓、动态站姿），或 CC0 扫描/低模人物（Poly Haven 有 CC0 人物模型）。**人物是尺度感的锚点，必须可信。**
6. **LOD 体系**：定义三档——近景（<200 m，高模 + 真实几何细节）、中景（200~800 m，中模 + 贴图替身）、远景（>800 m，低模 + 法线贴图）。巨构主体允许低模，但要有"中景细节层"（屋檐线、窗格、斗拱带可用贴图表现）。用 `InstancedMesh` + `mergeGeometries` 保持 draw call 可控（沿用 `util.js` 已有的按材质合批收集器）。

**验收**：站在观景点上，镜头对准任一殿宇的檐角放大 3 倍，能分辨瓦当、椽条、斗拱层次；柱子轮廓无棱角。

### 批次 P2 —— 光影与体积感（"震撼"的关键）

1. **加环境遮蔽**：GTAO（`three/examples/jsm/postprocessing/GTAOPass.js`，需 EffectComposer）或自写 SSAO。**这是把"低精度感"变成"扎实感"最有效的一步。**
   注意与现有自写管线的衔接：若改用 EffectComposer，需保留现有 bright pass / bloom / god rays / ACES 合成逻辑，或整体迁移到 `postprocessing` 库（若用 @takram/three-atmosphere 则必须用它）。
2. **巨构自阴影**：
   - 方案 A：CSM（级联阴影，`three/examples/jsm/csm/CSM.js`）覆盖近景到中景。
   - 方案 B：给巨构单独一张大范围阴影贴图（如 4096，覆盖天宫主殿群 ±1500 m），低频更新（静态几何可只渲染一次）。
   - 至少保证：**天宫主殿群有自阴影、擎天赤柱有明暗交界与自阴影、长廊檐下有暗部**。
3. **压住檐下与接触暗部**：把 `hemiIntensity` 从 1.7 降回合理值（0.9~1.2），**用 AO 而不是平光来保证暗部有细节**；去掉后期里的"抬黑"（`c * 0.97 + 0.022`）。
4. **空气透视升级**：用物理大气替换解析指数雾（@takram/three-atmosphere 或 @pmndrs/sky 的 `applyHaze`，或参照 Vanguard-Map 的 `fogManager.js` 自写 ray-march）。
   要求：远景按深度**去饱和 + 蓝移**（真实空气透视），而不仅是"混向雾色"。天空与雾必须共享同一套散射参数（太阳方向、密度、系数），否则地平线处会露缝。
5. **云海体积化**：
   - 方案 A：ray-march 高度云（低分辨率 + 双边上采样）。
   - 方案 B（成本低）：3~4 层视差云板 + 巨构腰部的**体积云带**（让云"咬"进建筑，而不是浮在前面或后面）。
   - 云雾团 `puffs` 增加密度变化，并明确布置"缠腰云"：天宫台基四周、赤柱中段、长廊柱脚。

**验收**：单看一张截图能判断出"太阳在哪、影子朝哪"；檐下和斗拱间有清晰暗部；2 公里外的巨构明显比 500 米处的更淡更蓝；云与建筑有穿插关系。

### 批次 P3 —— 镜头与后期

1. 降泛光（0.55 → 0.25~0.35）与体积光（0.5 → 0.3~0.4）强度；降低 emissive；去掉抬黑。
2. 加：轻微镜头色差、胶片颗粒（已有 0.018，可保留）、真实暗角、取景模式下的景深（DOF）。
3. 色调：靠 HDRI + 空气透视得到"赤霞金辉"，而不是靠后期分离色调硬染。保留暗部青蓝、亮部暖金的**高动态对比**。
4. 保持拍照链路可用：`post.render()` 返回后立刻 `renderer.domElement.toBlob()` 必须拿到正确画面（已验证 `preserveDrawingBuffer: true` 是必要的）。改动后重新验证 PNG 导出。

**验收**：画面不再"发光发亮发平"，暗部有细节，高光不过曝。

### 批次 P4 —— 尺度感与构图

1. **尺度参照物**：真实比例人物、旗幡、灯火、缆索、分层鸟群、栈道上的小物件（石灯、香炉、碑刻）。巨构上要有"人类活动痕迹"：窗、灯、阶梯、栈道、悬索。
2. **每个观景点给 2~3 个机位**（远眺 / 仰视 / 框景），取景模式可切换；`config.js` 的 `VIEWPOINTS` 里扩展 `shots` 数组。
3. 复核 8 个观景点的构图：低处景物是否被桥面/栏杆遮挡、主体是否居中或落在三分点、前景是否有框景元素。

**验收**：任一观景点的默认构图截图单独拿出来，可以直接当壁纸。

---

## 6. 硬性约束

1. **不入建筑内部**：所有巨构保持封闭体量，玩家只在栈道走廊内。
2. **保持交付形态**：单页 `index.html` + `dist/game.js`，双击可运行，**运行时零网络请求**。
3. **保持 8 景与路线拓扑**（可调 `look` / `fov` / 站位 / 增加机位）。
4. **Three.js 版本**：升级需说明理由（当前 r170）；引入 `postprocessing` / `@pmndrs/sky` / `@takram/three-atmosphere` 等库需评估体积与兼容性。
5. **性能预算**：目标中端独显 1080p 60 FPS。给出并监控：draw call 数、三角面数、贴图总显存、每帧 RT 数量。**必须提供画质档位**（沿用 `atmo.setQuality('high'|'medium'|'low')`）并在低档关闭最贵的效果。
6. **拍照可用**：`capture()` 导出的 PNG 必须带竖排题跋与朱印（当前已实现，改动后需回归验证）。
7. **素材授权**：引入的第三方素材登记到 `CREDITS.md`；优先 CC0。
8. **不要为了省事用 flatShading 或纯色材质**——这是本项目要摆脱的观感。

---

## 7. 验收标准（交付前逐条自查）

| # | 检查项 | 判据 |
|---|---|---|
| 1 | 无报错 | `node tools/shot.mjs out 1280 720` 全程 console 零 error、零 shader 编译警告 |
| 2 | 写实度 | 截图放大 200%，表面有法线细节与粗糙度变化；无 flatShading 硬边；无均匀纯色大面积 |
| 3 | 构造精度 | 檐角放大 3 倍可辨瓦当/椽条/斗拱层次；柱子无棱角；台基有须弥座 |
| 4 | 光影 | 有 AO；巨构有自阴影；檐下有暗部；暗部有细节而非死黑 |
| 5 | 纵深 | 远景去饱和 + 蓝移；云与建筑有穿插；地平线处天空与雾无缝 |
| 6 | 风格 | 观者判断为"实拍/引擎渲染的奇观"，而非卡通；建筑写实、氛围幻想 |
| 7 | 尺度感 | 有人物/灯火等可信参照物；巨构的"巨大"能被感知 |
| 8 | 性能 | 给出 draw call / 三角面 / 显存数据；三档画质可用 |
| 9 | 功能回归 | 八景、自动导览、取景模式、PNG 导出、界面、音频全部正常 |
| 10 | 离线 | 断网状态下双击 `index.html` 正常运行 |
| 11 | 授权 | `CREDITS.md` 完整 |

---

## 8. 建议的接手流程

1. **先复现基线**：`cd E:/Image/tiangong-tour && npm run build && node tools/shot.mjs baseline 1280 720`，看 `screenshots/` 里的现有截图，确认诊断（第 2 节）成立。
2. **先读参照**：`threejs-architecture-effects` 的屋面与斗拱实现、`temple-of-heaven-deepseek-flash` 的法线烘焙与 GTAO 管线、`linan` 的《营造法式》参数、`threejs-procedural-architecture` skill 的 `grammar-and-mesh-compiler.md`。
3. **按批次推进**（P0 → P1 → P2 → P3 → P4），每批出一组对比截图。
4. **每批结束**：更新 `CREDITS.md`、检查性能数据、确认八景功能未回归。
5. **最终交付**：更新 `screenshots/`，并在 `E:/Image/.workbuddy/memory/` 追加一条工作记录。

---

## 9. 一句话提醒

当前"不震撼"的根因不是模型不够多，而是**材质没有物理细节、几何没有构造精度、光影没有遮蔽与自阴影**。
按 P0 → P1 → P2 的顺序把这三件事补上，震撼感会自然出现；反过来先调后期和构图，只会得到"更精致的卡通"。
