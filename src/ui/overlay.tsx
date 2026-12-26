import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useBackLayer } from "../state/navigation";
import { Button, IconButton } from "./button";
import { cx } from "./cx";
import { useFieldId, TextInput } from "./fields";
import { tr, useUiLanguage } from "./language";
import { calm, useMedia, usePresence } from "./presence";

const NARROW = "(max-width: 639px)";

/**
 * A window over the page: a sheet from below on a phone, a centred window or a
 * page from the side elsewhere. Back, Escape and a tap beside it close it.
 */
export function Sheet({ open, onClose, title, size = "normal", side, footer, children, className }: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  size?: "small" | "normal" | "large" | "full";
  /** Comes from the right on wide screens and stays at full height */
  side?: boolean;
  /** Stays in place below the scrolling content */
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const { mounted, closing } = usePresence(open, 280);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useFieldId();
  const { t } = useUiLanguage();
  useBackLayer(open, onClose);

  useEffect(() => {
    const dialog = ref.current;
    if (!mounted || !dialog || dialog.open) return;
    const before = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      before?.focus?.({ preventScroll: true });
    };
  }, [mounted]);

  // When something inside of it opens or another step takes its place, the window grows or shrinks to it
  useEffect(() => {
    const body = ref.current?.firstElementChild as HTMLElement | undefined;
    if (!mounted || !body) return;
    let height = body.offsetHeight, moving: Animation | undefined;
    const settle = () => {
      const now = body.offsetHeight, by = Math.abs(now - height), was = height;
      height = now;
      if (by < 14 || calm() || body.closest("[data-closing]")) return;
      moving = body.animate({ height: [`${was}px`, `${now}px`], overflow: ["clip", "clip"] }, { duration: Math.min(380, 200 + by * 0.4), easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      moving.finished.then(() => { moving = undefined; settle(); }, () => {});
    };
    const watch = new ResizeObserver(() => moving || settle());
    watch.observe(body);
    return () => { watch.disconnect(); moving?.cancel(); };
  }, [mounted]);

  if (!mounted) return null;
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-closing={closing || undefined}
      className={cx("sheet", `sheet-${size}`, side && "sheet-side", className)}
      // Escape is handled with the back key, so that one press closes one layer.
      onCancel={(e) => e.preventDefault()}
      // Told late: by then the window may be open again.
      onClose={(e) => open && !e.currentTarget.open && onClose()}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-body">
        <header className="sheet-head">
          <h2 id={titleId} className="sheet-title">{title}</h2>
          <IconButton label={t("关闭", "Close")} onClick={onClose}><X /></IconButton>
        </header>
        <div className="sheet-content">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </dialog>,
    document.body
  );
}

/* Questions */

interface Question {
  title: string;
  text?: ReactNode;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  /** Asks for a line of text. An empty one can't be confirmed unless `optional` */
  input?: { value?: string; placeholder?: string; optional?: boolean };
}

let show: ((question: Question & { answer: (value: string | null) => void }) => void) | undefined;

/** Asks the player. Resolves to null when they step back. */
function ask(question: Question): Promise<string | null> {
  return new Promise((answer) => (show ? show({ ...question, answer }) : answer(null)));
}

export const confirm = async (question: Omit<Question, "input">): Promise<boolean> =>
  (await ask(question)) !== null;

export const promptText = (question: Question & { input: NonNullable<Question["input"]> }) => ask(question);

/** For things that can't be undone. */
export const confirmDelete = (title: string, text?: ReactNode): Promise<boolean> =>
  confirm({ title, text, confirm: tr("删除", "Delete"), danger: true });

/** Shows the questions. Stands once in the app. */
export function QuestionHost() {
  const [current, setCurrent] = useState<(Question & { answer: (value: string | null) => void }) | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  useEffect(() => {
    show = (question) => {
      setCurrent((before) => {
        before?.answer(null);
        return question;
      });
      setText(question.input?.value ?? "");
      setOpen(true);
    };
    return () => void (show = undefined);
  }, []);
  const finish = (value: string | null) => {
    current?.answer(value);
    setOpen(false);
  };
  if (!current) return null;
  const blocked = current.input && !current.input.optional && !text.trim();
  return (
    <Sheet
      open={open}
      onClose={() => finish(null)}
      title={current.title}
      size="small"
      className="sheet-question"
      footer={
        <>
          <Button onClick={() => finish(null)}>{current.cancel ?? tr("取消", "Cancel")}</Button>
          <Button
            kind={current.danger ? "danger" : "primary"}
            disabled={blocked}
            autoFocus={!current.input && !current.danger}
            onClick={() => finish(text)}
          >
            {current.confirm}
          </Button>
        </>
      }
    >
      {current.text && <div className="sheet-text">{current.text}</div>}
      {current.input && (
        <TextInput
          autoFocus
          aria-label={current.title}
          value={text}
          onChange={setText}
          placeholder={current.input.placeholder}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && !blocked) finish(text);
          }}
        />
      )}
    </Sheet>
  );
}

/* Menus */

export interface MenuItem {
  label: ReactNode;
  icon?: ReactNode;
  onSelect: () => void;
  /** A second, quieter line */
  help?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  /** For a choice: whether it is the current one */
  checked?: boolean;
  /** Draws a line above */
  separated?: boolean;
  /** `help` is a state that one looks up here: a look may show it large */
  reading?: boolean;
  className?: string;
}

/** Items beside a button. On a phone they come as a sheet from below. */
export function Menu({ open, onClose, anchor, title, items }: {
  open: boolean;
  onClose: () => void;
  anchor: RefObject<HTMLElement | null>;
  title: string;
  items: ReadonlyArray<MenuItem | false | null | undefined>;
}) {
  const narrow = useMedia(NARROW);
  const shown = items.filter((item): item is MenuItem => Boolean(item));
  const list = shown.map((item, i) => (
    <button
      key={i}
      type="button"
      role={item.checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={item.checked}
      disabled={item.disabled}
      className={cx("menu-item", item.danger && "is-danger", item.separated && "is-separated", item.reading && Boolean(item.help) && "is-reading", item.className)}
      onClick={() => {
        onClose();
        item.onSelect();
      }}
    >
      {item.icon && <span className="menu-icon" aria-hidden>{item.icon}</span>}
      <span className="menu-text">
        <span>{item.label}</span>
        {item.help && <span className="field-help">{item.help}</span>}
      </span>
    </button>
  ));
  if (narrow) {
    return (
      <Sheet open={open} onClose={onClose} title={title} size="small" className="sheet-menu">
        <div role="menu" aria-label={title} className="menu-list">{list}</div>
      </Sheet>
    );
  }
  return <Popover open={open} onClose={onClose} anchor={anchor} label={title} role="menu">{list}</Popover>;
}

/** A small window that belongs to a button. */
export function Popover({ open, onClose, anchor, label, role = "dialog", children, className }: {
  open: boolean;
  onClose: () => void;
  anchor: RefObject<HTMLElement | null>;
  label: string;
  role?: "menu" | "dialog";
  children: ReactNode;
  className?: string;
}) {
  const { mounted, closing } = usePresence(open, 150);
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number; above: boolean }>();
  useBackLayer(open, onClose);

  useLayoutEffect(() => {
    const box = ref.current;
    const from = anchor.current?.getBoundingClientRect();
    if (!open || !box || !from) return;
    const { offsetWidth: width, offsetHeight: height } = box;
    const above = from.bottom + height + 12 > innerHeight && from.top > innerHeight - from.bottom;
    setPlace({
      left: Math.max(8, Math.min(innerWidth - width - 8, from.right - width > 8 ? from.right - width : from.left)),
      top: above ? Math.max(8, from.top - height - 6) : Math.min(innerHeight - height - 8, from.bottom + 6),
      above,
    });
    box.querySelector<HTMLElement>("button:not(:disabled), input, select, textarea")?.focus({ preventScroll: true });
  }, [open, anchor, mounted]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !anchor.current?.contains(target)) onClose();
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", onClose);
    };
  }, [open, onClose, anchor]);

  if (!mounted) return null;
  return createPortal(
    <div
      ref={ref}
      role={role}
      aria-label={label}
      data-closing={closing || undefined}
      data-above={place?.above || undefined}
      className={cx("popover", className)}
      style={place ? { left: place.left, top: place.top } : { visibility: "hidden" }}
      onKeyDown={(e) => {
        if (role !== "menu" || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
        e.preventDefault();
        const all = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)")];
        const at = all.indexOf(document.activeElement as HTMLElement);
        all[(at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
      }}
    >
      {children}
    </div>,
    // Inside of an open window, or it would lie under it.
    anchor.current?.closest("dialog") ?? document.body
  );
}

/** A button with a menu. */
export function MenuButton({ label, icon, items, size, className }: {
  label: string;
  icon: ReactNode;
  items: ReadonlyArray<MenuItem | false | null | undefined>;
  size?: "small" | "normal";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <IconButton
        ref={ref}
        label={label}
        size={size}
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((now) => !now)}
      >
        {icon}
      </IconButton>
      <Menu open={open} onClose={() => setOpen(false)} anchor={ref} title={label} items={items} />
    </>
  );
}
