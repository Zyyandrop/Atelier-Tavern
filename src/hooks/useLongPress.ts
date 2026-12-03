import { useEffect, useRef } from "react";
import type { MouseEvent, PointerEvent } from "react";

export function useLongPress() {
  const gesture = useRef<{ timer?: number; id: number; x: number; y: number; fired: boolean } | undefined>(undefined);
  const cancel = () => {
    window.clearTimeout(gesture.current?.timer);
    gesture.current = undefined;
  };
  useEffect(() => cancel, []);

  return {
    bind<T extends HTMLElement>(open: () => void, ignoreControls = false) {
      function isControl(target: EventTarget | null) {
        return ignoreControls && target instanceof Element &&
          Boolean(target.closest("button, a, input, textarea, select, [role=button]"));
      }
      return {
        onPointerDown(event: PointerEvent<T>) {
          if (!event.isPrimary || event.button !== 0 || isControl(event.target)) return;
          cancel();
          const press = { id: event.pointerId, x: event.clientX, y: event.clientY, fired: false, timer: 0 };
          gesture.current = press;
          press.timer = window.setTimeout(() => {
            press.fired = true;
            open();
          }, 500);
        },
        onPointerMove(event: PointerEvent<T>) {
          const press = gesture.current;
          if (press?.id === event.pointerId && !press.fired &&
              Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) cancel();
        },
        onPointerUp(event: PointerEvent<T>) {
          const press = gesture.current;
          if (press?.id !== event.pointerId) return;
          if (press.fired) window.clearTimeout(press.timer);
          else cancel();
        },
        onPointerCancel: cancel,
        onPointerLeave() {
          if (!gesture.current?.fired) cancel();
        },
        onContextMenu(event: MouseEvent<T>) {
          if (isControl(event.target)) return;
          event.preventDefault();
          cancel();
          open();
          gesture.current = { id: -1, x: 0, y: 0, fired: true };
        },
      };
    },
    consumeClick(event: MouseEvent) {
      if (!event.detail || !gesture.current?.fired) return false;
      cancel();
      return true;
    },
  };
}
