import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { PaneSide } from "./workbench-layout";

type DragSession = {
  pointerId: number;
  startX: number;
  startWidth: number;
  minWidth: number;
  maxWidth: number;
  lastWidth: number;
};

type Props = {
  side: PaneSide;
  hidden?: boolean;
  label: string;
  min: number;
  max: number;
  valueNow: number;
  onDragStart: () => { startWidth: number; maxWidth: number };
  onDragMove: (width: number) => void;
  onDragEnd: (width: number) => void;
  onDragCancel: () => void;
  onStep: (delta: number) => void;
  onReset: () => void;
};

/**
 * 零占位竖向三点拖动条（悬浮在原 2px 面板缝隙正中，不撑宽间隙）。
 * 交互高亮复用全局滚动条三态灰阶：常态 --border-strong / 悬停 --text-muted / 拖动 --text-primary。
 */
export function WorkbenchSash({
  side,
  hidden = false,
  label,
  min,
  max,
  valueNow,
  onDragStart,
  onDragMove,
  onDragEnd,
  onDragCancel,
  onStep,
  onReset,
}: Props) {
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<DragSession | null>(null);

  useEffect(() => {
    if (!dragging) return;
    document.body.classList.add("workbench-resizing");
    return () => document.body.classList.remove("workbench-resizing");
  }, [dragging]);

  function finishDrag(target: HTMLDivElement, pointerId: number, commit: boolean) {
    const session = dragRef.current;
    if (!session || session.pointerId !== pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (target.hasPointerCapture?.(pointerId)) target.releasePointerCapture(pointerId);
    if (commit) onDragEnd(session.lastWidth);
    else onDragCancel();
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (hidden || event.button !== 0) return;
    event.preventDefault();
    const { startWidth, maxWidth } = onDragStart();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth,
      minWidth: min,
      maxWidth,
      lastWidth: startWidth,
    };
    setDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const session = dragRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    const dx = event.clientX - session.startX;
    const signed = side === "left" ? dx : -dx;
    const clamped = Math.round(Math.min(session.maxWidth, Math.max(session.minWidth, session.startWidth + signed)));
    if (clamped !== session.lastWidth) {
      session.lastWidth = clamped;
      onDragMove(clamped);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (hidden) return;
    const step = event.shiftKey ? 4 : 16;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      onStep(side === "left" ? -step : step);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      onStep(side === "left" ? step : -step);
    } else if (event.key === "Home" || event.key === "Enter") {
      event.preventDefault();
      onReset();
    }
  }

  return (
    <div
      className={`workbench-sash workbench-sash-${side}${dragging ? " dragging" : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(valueNow)}
      tabIndex={hidden ? -1 : 0}
      hidden={hidden}
      title="拖拽调节栏宽，双击恢复默认比例"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishDrag(e.currentTarget, e.pointerId, true)}
      onPointerCancel={(e) => finishDrag(e.currentTarget, e.pointerId, false)}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
    >
      <span className="workbench-sash-grip" aria-hidden="true">
        <i className="workbench-sash-dot" />
        <i className="workbench-sash-dot" />
        <i className="workbench-sash-dot" />
      </span>
    </div>
  );
}
