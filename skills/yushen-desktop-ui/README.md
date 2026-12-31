# 桌面端与 PC 端工作台／管理台 UI 工艺

`yushen-desktop-ui` · 把多栏工作台、画布工具和 PC 端运营后台做成克制、齐整、跨分辨率不崩的工程级界面。

## 何时使用

新建、重构或评审 PC 端工具工作台（多栏编辑器、画布、设备控制台）与数据密集型管理后台（列表、筛选、审阅 Diff、长表单、策略配置），解决配色杂乱、标题加粗发糊、满屏气泡、横线封口、滚动条压盖控件、跨页主按钮乱跳、表格行高参差、2K 屏比例失衡或同屏反复播报同一信息等问题。

不用于移动端 H5、营销落地页或纯品牌创意视觉稿。

## 目录内容

- `SKILL.md`：8 条设计铁律、6 档封闭字号与栅格常量速查、6 步执行工作流。
- `assets/`：零业务耦合的基础设计基座——`tokens.css`、`scrollbars.css`、`workbench-shell.css`、`workbench-layout.ts`、`WorkbenchSash.tsx`、`ui-contract.template.md`。
- `scripts/lint-ui.mjs`：零依赖 Node.js 静态门禁（含 `scripts/lint-ui.test.mjs` 正反单测），拦截紫色与裸色、非 `400` 加粗与裸字号、越级圆角与大胶囊、Chromium 滚动条反杀与 `scrollbar-gutter: stable`、圆角面板内部横线封口、原生 `<select>` 未去外观、行内状态盒与实心彩块 Toast。
- `references/visual-checklist.md`：覆盖 `1280×800`、`1440×900`、`2560×1440`、滚动态特写与跨页象限轨迹的实机视觉验收单。
- `references/sources.md`：跨平台字体物理规律、黄金→白银比例推导与公开设计体系依据及边界。

## 调用示例

```text
请用 $yushen-desktop-ui 重构这个 PC 端管理后台的前端 UI。
保留既有全部业务能力、权限边界和 E2E 测试，接入通用设计基座与静态门禁，
并在 1280×800、1440×900、2560×1440 三档视口下完成实机截图自检。
```

## 运行静态门禁

无需安装额外依赖（Node.js 18+ 即可），在目标项目根目录执行：

```sh
node <skill-dir>/scripts/lint-ui.mjs src
```

可选参数：`--tokens <tokens.css路径>`、`--exempt <逗号分隔的豁免文件名>`。运行门禁自带单测：

```sh
node --test <skill-dir>/scripts/lint-ui.test.mjs
```

[执行规则](SKILL.md) · [实机验收单](references/visual-checklist.md) · [设计依据与边界](references/sources.md) · [来源与致谢](../../ACKNOWLEDGEMENTS.md#桌面端-ui-工艺)
