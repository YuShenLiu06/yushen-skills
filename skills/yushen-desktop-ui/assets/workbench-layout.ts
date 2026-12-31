/**
 * 通用工作台三栏比例与拖拽宽度持久化（P2 黄金→白银连续曲线）。
 *
 * - 1280px：人因保底（画布 ~59%）
 * - 1440px：黄金分割 φ ≈ 1.618（38.5% : 61.5%）
 * - 1920px：三分法 1:2（33.2% : 66.8%）
 * - 2560px（2K）：白银分割 δs = 1 + √2 ≈ 2.414（29.3% : 70.7%）
 * - >2560px：默认上限封顶，防止单列表单过宽拉散
 * - 手动拖动后按像素记忆，始终保护中央主区 ≥ MIN_MAIN_WIDTH；双击复位默认曲线。
 */

export type PaneSide = "left" | "right";

export type WorkbenchWidths = {
  left: number | null;
  right: number | null;
};

export type PaneSpec = {
  min: number;
  max: number;
  defaultMax: number;
  intercept: number;
  slope: number;
};

export const ACTIVITY_RAIL_WIDTH = 44;
export const MIN_MAIN_WIDTH = 420;
export const OVERLAY_BREAKPOINT = 850;

export const PANE_LIMITS: Record<PaneSide, PaneSpec> = {
  left: { min: 224, max: 420, defaultMax: 338, intercept: 114, slope: 0.0875 },
  right: { min: 244, max: 420, defaultMax: 358, intercept: 134, slope: 0.0875 },
};

export const DEFAULT_WORKBENCH_WIDTHS: WorkbenchWidths = { left: null, right: null };

export function defaultPaneWidth(side: PaneSide, viewportWidth: number): number {
  const spec = PANE_LIMITS[side];
  const raw = spec.intercept + spec.slope * Math.max(0, viewportWidth);
  return Math.round(Math.min(spec.defaultMax, Math.max(spec.min, raw)));
}

export function fixedChromeOverhead(hasActivityRail: boolean, rightOpen: boolean): number {
  return 4 + (hasActivityRail ? ACTIVITY_RAIL_WIDTH : 0) + 2 + 2 + (rightOpen ? 2 : 0);
}

export function maxPaneWidth(
  side: PaneSide,
  containerWidth: number,
  oppositeOpen: boolean,
  oppositeWidth: number,
  hasActivityRail = true,
): number {
  const spec = PANE_LIMITS[side];
  if (!Number.isFinite(containerWidth) || containerWidth <= OVERLAY_BREAKPOINT) return spec.max;
  const rightOpen = side === "right" ? true : oppositeOpen;
  const overhead = fixedChromeOverhead(hasActivityRail, rightOpen);
  const available = Math.floor(
    containerWidth - overhead - MIN_MAIN_WIDTH - (oppositeOpen ? oppositeWidth : 0),
  );
  return Math.max(spec.min, Math.min(spec.max, available));
}

export function clampPaneWidth(
  side: PaneSide,
  width: number,
  context: { containerWidth: number; oppositeOpen: boolean; oppositeWidth: number; hasActivityRail?: boolean },
): number {
  const spec = PANE_LIMITS[side];
  const ceiling = maxPaneWidth(
    side,
    context.containerWidth,
    context.oppositeOpen,
    context.oppositeWidth,
    context.hasActivityRail ?? true,
  );
  const finite = Number.isFinite(width) ? width : spec.min;
  return Math.round(Math.min(ceiling, Math.max(spec.min, finite)));
}

export function resolveEffectiveWidths(
  saved: WorkbenchWidths,
  context: { containerWidth: number; leftOpen: boolean; rightOpen: boolean; hasActivityRail?: boolean },
): WorkbenchWidths {
  const { containerWidth, leftOpen, rightOpen, hasActivityRail = true } = context;
  if (!Number.isFinite(containerWidth) || containerWidth <= OVERLAY_BREAKPOINT) {
    return { left: null, right: null };
  }
  const baseLeft = saved.left ?? defaultPaneWidth("left", containerWidth);
  const baseRight = saved.right ?? defaultPaneWidth("right", containerWidth);
  let left = saved.left;
  let right = saved.right;

  if (left !== null && leftOpen) {
    left = clampPaneWidth("left", left, {
      containerWidth,
      oppositeOpen: rightOpen,
      oppositeWidth: rightOpen ? (right ?? baseRight) : 0,
      hasActivityRail,
    });
  }
  if (right !== null && rightOpen) {
    right = clampPaneWidth("right", right, {
      containerWidth,
      oppositeOpen: leftOpen,
      oppositeWidth: leftOpen ? (left ?? baseLeft) : 0,
      hasActivityRail,
    });
  }
  if (left !== null && right !== null && leftOpen && rightOpen) {
    const budget = containerWidth - fixedChromeOverhead(hasActivityRail, true) - MIN_MAIN_WIDTH;
    const total = left + right;
    if (budget > 0 && total > budget) {
      const minTotal = PANE_LIMITS.left.min + PANE_LIMITS.right.min;
      if (budget <= minTotal) {
        left = PANE_LIMITS.left.min;
        right = PANE_LIMITS.right.min;
      } else {
        const extraBudget = budget - minTotal;
        const extraTotal = Math.max(1, total - minTotal);
        left = Math.round(PANE_LIMITS.left.min + ((left - PANE_LIMITS.left.min) / extraTotal) * extraBudget);
        right = Math.max(PANE_LIMITS.right.min, Math.floor(budget - left));
      }
    }
  }
  return { left, right };
}

export function readWorkbenchWidths(storageKey: string): WorkbenchWidths {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return DEFAULT_WORKBENCH_WIDTHS;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const norm = (side: PaneSide, v: unknown) => {
      const n = typeof v === "number" ? v : NaN;
      const spec = PANE_LIMITS[side];
      return Number.isFinite(n) && n >= spec.min && n <= spec.max ? Math.round(n) : null;
    };
    return { left: norm("left", parsed.left), right: norm("right", parsed.right) };
  } catch {
    return DEFAULT_WORKBENCH_WIDTHS;
  }
}

export function writeWorkbenchWidths(storageKey: string, widths: WorkbenchWidths): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(widths));
  } catch {
    // ignore storage quota / privacy mode errors
  }
}
