# 设计依据与边界

本技能的约束来自跨平台渲染物理、人机交互实证研究与成熟桌面／后台软件的工程实践，不把经验数字包装成普适定律。

## 1. 排版与跨平台渲染依据

| 决策 | 依据 | 适用边界 |
|---|---|---|
| **全站 `font-weight: 400` + `font-synthesis: none`** | Windows 默认中文字体 `Microsoft YaHei UI` 仅提供 `400`（Regular）与 `700`（Bold）两档字重；在 CSS 中写 `500` 会导致拉丁字符加粗而中文保持 `400`（同行字重分裂），写 `600` 会直接跳变到极粗的 `700`，在小字号高密度汉字界面中糊成一团。改用单调离散字号阶梯 + 三档前景明度 + 分隔线建层级，在 Windows 与 macOS Retina 上观感一致。 | 若项目明确在纯英文营销站或已打包完整可变中文字体（`400/500/600` 实字重）的品牌展示页中使用，不必强锁 `400`。 |
| **基准正文 `12px` 与 6 档封闭字号（`11/12/13/14/16/28px`）** | `12px` 与 `16px` 在 Windows 常见 `100% / 125% / 150%` 与 macOS `200%` 缩放下均能落到整像素物理网格；中文汉字笔画密度远高于英文字母，因此不照搬 VS Code 的 `11px` 全大写粗体作为分组标题，只将 `11px` 限定于单位、`<kbd>`、短微标与坐标读数。 | 面向长文沉浸阅读的正文区允许单独切大字号档位；极少数画布物理坐标（mm/pt）SVG 标注可单行豁免。 |

## 2. 比例与多视口布局依据

| 资料 / 体系 | 采用的工程逻辑 | 边界 |
|---|---|---|
| **Christopher D. Green (1995)**, *"All that glitters: A review of psychological research on the aesthetics of the golden section"*, *Perception*, 24(8), 937–968 | 黄金分割 `φ ≈ 1.618` 在常规桌面视口（`1440×900`）提供温和舒适的主副区平衡，但人眼并不会为小数点后三位牺牲可读性；表单可读宽度与最小操作区必须优先于抽象比例。 | 不把 `38.2% : 61.8%` 硬套到 `1280px` 窄屏（会挤爆主区）或 `2560px+` 超宽屏（会把侧栏拉散）。 |
| **Xiaojun Bi & Ravin Balakrishnan (2009, ACM CHI)**；**Lauren Shupp, Robert Ball, Chris North (GI / CHI)** | 高分大屏（2K+）的效率红利来自扩大中央视野焦点区，同时避免极窄边缘侧栏带来的 Fitts 定律距离惩罚与频繁折行；因此采用三明治 `clamp()` 曲线（`1280` 人因保底 → `1440` 黄金分割 `φ` → `1920` 三分法 → `2560` 白银分割 `δs = 1+√2` 封顶），并把最终调宽权交还用户（零占位三点拖动条 + 本机记忆 + 双击复位）。 | 低于 `850px` 的窄窗切换为抽屉/单栏，不强行维持三栏并排。 |
| **VS Code 布局与滚动条规范** | 借鉴单层标题栏、零占位 Sash 隐形热区、三态无彩滚动条与 `4px` 交互控件圆角。参考：[baseSizes.ts](https://github.com/microsoft/vscode/blob/5333c1dd678257d8b3d71cbd683e0923ad2d3d0d/src/vs/platform/theme/common/sizes/baseSizes.ts)、[scrollbar-control](https://code.visualstudio.com/api/references/theme-color#scrollbar-control)。 | 不复制 VS Code 的 `11px` 英文全大写粗体分组头，也不复制其高密度编辑器专用状态栏。 |
| **Fluent 2 边角指引 & unslop 圆角分层** | 按控件与容器角色区分圆角层级（交互控件 `4px`、独立面板 `8px`、卡片 `12–16px`、浮层弹窗 `14–20px`、贴边按钮与下划线标签 `0px`），避免满屏 `999px` 胶囊与套娃大圆角。参考：[Fluent 2 Shapes](https://fluent2.microsoft.design/shapes/)、[unslop](https://heydamir.design/unslop)（Damir Sokolovsky，CC BY 4.0）。 | 仅借鉴层级分类思想，具体尺寸与门禁脚本为本技能独立编写。 |

## 3. 跨浏览器滚动条与几何实证边界

- **Chromium 标准滚动条属性覆盖问题**：现代 Chromium 支持标准 `scrollbar-width` 后，若在全局无条件声明 `scrollbar-width: thin`，会直接覆盖 `::-webkit-scrollbar` 伪元素设置。因此必须在 `scrollbars.css` 中使用 `@supports not selector(::-webkit-scrollbar)` 隔离标准属性。
- **macOS 叠层滚动条 vs Windows 经典滚动条对称性**：写死 `scrollbar-gutter: stable` 或 `padding-right: calc(16px - 11px)` 在 macOS 叠层滚动条下会导致内容整体向右偏移且滑块压盖控件。采用父容器 `container-type: inline-size` 配合 `padding-inline-end: max(var(--space-1), var(--space-4) + 100% - 100cqi)` 可在双平台同时保持 `16px : 16px` 对称且零压盖。
