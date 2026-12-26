import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { GripVertical } from "lucide-react";
import { tr } from "./language";
import { calm } from "./presence";

/**
 * A list whose rows can be moved by a handle, with a finger, a mouse or the arrow
 * keys. `render` puts the handle where it belongs in the row.
 */
export function Sortable<T extends { id: string }>({ items, onMove, render, className = "list" }: {
  items: readonly T[];
  /** The ids in their new order */
  onMove: (ids: string[]) => void;
  render: (item: T, handle: ReactNode) => ReactNode;
  className?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; from: number; to: number; dy: number; size: number } | null>(null);
  const start = useRef(0);
  const ids = items.map((item) => item.id);

  // Rows that change places by a key or a menu slide there. A finger has already put them where they go.
  const places = useRef(new Map<string, number>());
  const dropped = useRef(false);
  const order = ids.join("\n");
  const measure = () => {
    const rows = [...(list.current?.children ?? [])].filter((row): row is HTMLElement => row instanceof HTMLElement && row.dataset.id !== undefined && row.dataset.leaving === undefined);
    return new Map(rows.map((row) => [row.dataset.id!, row.offsetTop]));
  };
  useLayoutEffect(() => {
    const now = measure(), before = places.current;
    const same = now.size === before.size && [...now.keys()].every((id) => before.has(id));
    if (same && !dropped.current && !calm()) {
      for (const row of list.current?.children ?? []) {
        const id = (row as HTMLElement).dataset.id!;
        const by = (before.get(id) ?? 0) - (now.get(id) ?? 0);
        if (by) row.animate({ translate: [`0 ${by}px`, "0 0"] }, { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      }
    }
    dropped.current = false;
    places.current = now;
  }, [order]);

  const moved = (from: number, to: number) => {
    const next = [...ids];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>, id: string, from: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = e.clientY;
    const row = list.current?.children[from] as HTMLElement | undefined;
    setDrag({ id, from, to: from, dy: 0, size: row?.offsetHeight ?? 0 });
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (!drag || !list.current) return;
    const dy = e.clientY - start.current;
    const rows = [...list.current.children] as HTMLElement[];
    const middle = rows[drag.from].offsetTop + rows[drag.from].offsetHeight / 2 + dy;
    let to = drag.from;
    rows.forEach((row, i) => {
      const centre = row.offsetTop + row.offsetHeight / 2;
      if (i > drag.from && middle > centre) to = Math.max(to, i);
      if (i < drag.from && middle < centre) to = Math.min(to, i);
    });
    setDrag({ ...drag, dy, to });
  };
  const drop = () => {
    if (drag && drag.to !== drag.from) {
      dropped.current = true;
      onMove(moved(drag.from, drag.to));
    }
    setDrag(null);
  };
  const onKeyDown = (e: KeyboardEvent, at: number) => {
    const to = at + (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0);
    if (to === at || to < 0 || to >= ids.length) return;
    e.preventDefault();
    places.current = measure();
    onMove(moved(at, to));
  };

  const shift = (i: number) => {
    if (!drag) return undefined;
    if (i === drag.from) return `translateY(${drag.dy}px)`;
    if (i > drag.from && i <= drag.to) return `translateY(${-drag.size}px)`;
    if (i < drag.from && i >= drag.to) return `translateY(${drag.size}px)`;
    return undefined;
  };

  return (
    <div ref={list} role="list" className={className} data-dragging={drag ? "" : undefined} style={{ position: "relative" }}>
      {items.map((item, i) => (
        <div
          key={item.id}
          role="listitem"
          className="sortable"
          data-id={item.id}
          data-dragged={drag?.id === item.id || undefined}
          style={{ transform: shift(i) }}
        >
          {render(
            item,
            <button
              type="button"
              className="drag-handle"
              aria-label={tr("拖动排序，或按上下方向键", "Drag to move, or press the arrow keys")}
              onPointerDown={(e) => onPointerDown(e, item.id, i)}
              onPointerMove={onPointerMove}
              onPointerUp={drop}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              <GripVertical aria-hidden />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
