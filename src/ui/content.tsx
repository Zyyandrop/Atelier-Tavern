import { useId, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode, type Ref } from "react";
import { ChevronRight, User } from "lucide-react";
import { fileInputAccept } from "../engine/platform-http";
import { useAssetUrl } from "../hooks/useAssetUrl";
import type { CharacterCard } from "../types/models";
import { Button, type ButtonProps } from "./button";
import { cx } from "./cx";

/** Tabs over a panel. The strip scrolls sideways when it is too long. */
export function Tabs<T extends string>({ value, tabs, onChange, label }: {
  value: T;
  tabs: ReadonlyArray<{ id: T; label: ReactNode; icon?: ReactNode; count?: number }>;
  onChange: (id: T) => void;
  label: string;
}) {
  // More words than fit: the chosen one is always in sight, whoever chose it.
  const strip = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  const last = useRef(-1);
  useLayoutEffect(() => {
    const box = strip.current!;
    const tab = box.querySelector("[aria-selected=true]");
    // From which side the panel comes: see flow.ts
    const at = tabs.findIndex((one) => one.id === value);
    if (last.current >= 0) box.dataset.way = at < last.current ? "back" : "on";
    last.current = at;
    if (tab && box.scrollWidth > box.clientWidth) {
      const [whole, one] = [box.getBoundingClientRect(), tab.getBoundingClientRect()];
      const by = one.left + one.width / 2 - whole.left - whole.width / 2;
      box.scrollTo({ left: box.scrollLeft + by, behavior: placed.current ? "smooth" : "auto" });
    }
    placed.current = true;
  }, [value]);
  const move = (by: number) => {
    const at = tabs.findIndex((tab) => tab.id === value);
    onChange(tabs[(at + by + tabs.length) % tabs.length].id);
    requestAnimationFrame(() => strip.current?.querySelector<HTMLElement>("[aria-selected=true]")?.focus());
  };
  return (
    <div
      ref={strip}
      role="tablist"
      aria-label={label}
      className="tabs"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") move(1);
        else if (e.key === "ArrowLeft") move(-1);
      }}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`tab-${tab.id}`}
          aria-selected={tab.id === value}
          aria-controls={`panel-${tab.id}`}
          tabIndex={tab.id === value ? 0 : -1}
          className="tab"
          onClick={() => onChange(tab.id)}
        >
          {tab.icon}
          <span>{tab.label}</span>
          {Boolean(tab.count) && <span className="tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} className={cx("tab-panel", className)}>
      {children}
    </div>
  );
}

/** A part of a page with a heading. */
export function Section({ title, about, action, children, className }: {
  title?: ReactNode;
  about?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx("section", className)}>
      {(title || action) && (
        <header className="section-head">
          <div>
            {title && <h3 className="section-title">{title}</h3>}
            {about && <p className="field-help">{about}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/** Rows under each other. */
export function List({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return <ul className={cx("list", className)} aria-label={label}>{children}</ul>;
}

/** One row: something in front, a title with a line below, something at the end. */
export function Row({ lead, title, text, meta, end, onClick, current, disabled, className, press }: {
  lead?: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  /** Small, at the end of the title line: a time, a number */
  meta?: ReactNode;
  /** Controls. They are not part of the row's own button */
  end?: ReactNode;
  onClick?: () => void;
  current?: boolean;
  disabled?: boolean;
  className?: string;
  /** Handlers for a long press, from useLongPress */
  press?: HTMLAttributes<HTMLElement>;
}) {
  const body = (
    <>
      {lead && <span className="row-lead">{lead}</span>}
      <span className="row-text">
        <span className="row-line">
          <span className="row-title">{title}</span>
          {meta && <span className="row-meta">{meta}</span>}
        </span>
        {text && <span className="row-sub">{text}</span>}
      </span>
    </>
  );
  return (
    <li className={cx("row", current && "is-current", disabled && "is-disabled", className)}>
      {onClick ? (
        <button type="button" className="row-main" onClick={onClick} disabled={disabled}
          aria-current={current || undefined} {...press}>
          {body}
        </button>
      ) : (
        <div className="row-main">{body}</div>
      )}
      {end && <span className="row-end">{end}</span>}
    </li>
  );
}

/** Opens and closes what belongs to its title. */
export function Disclosure({ title, meta, open: asked, defaultOpen = false, onToggle, children, className }: {
  title: ReactNode;
  meta?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
  children: ReactNode;
  className?: string;
}) {
  const [own, setOwn] = useState(defaultOpen);
  const open = asked ?? own;
  const id = useId();
  return (
    <div className={cx("disclosure", open && "is-open", className)} data-flow="open">
      <button
        type="button"
        className="disclosure-head"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOwn(!open);
          onToggle?.(!open);
        }}
      >
        <ChevronRight className="disclosure-arrow" aria-hidden />
        <span className="disclosure-title">{title}</span>
        {meta && <span className="row-meta">{meta}</span>}
      </button>
      {open && <div id={id} className="disclosure-body">{children}</div>}
    </div>
  );
}

/** What stands where nothing is yet: one line, and what to do about it. */
export function Empty({ icon, title, text, children }: {
  icon?: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      {icon && <span className="empty-icon" aria-hidden>{icon}</span>}
      <p className="empty-title">{title}</p>
      {text && <p className="field-help">{text}</p>}
      {children && <div className="empty-actions">{children}</div>}
    </div>
  );
}

export function Tag({ children, tone, onRemove }: {
  children: ReactNode;
  tone?: "accent" | "good" | "warn" | "danger";
  onRemove?: () => void;
}) {
  return (
    <span className={cx("tag", tone && `tag-${tone}`)}>
      {children}
      {onRemove && <button type="button" className="tag-remove" aria-label="×" onClick={onRemove}>×</button>}
    </span>
  );
}

export function Note({ tone = "info", children, action }: {
  tone?: "info" | "good" | "warn" | "danger";
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={cx("note", `note-${tone}`)} role={tone === "danger" ? "alert" : undefined}>
      <div className="note-text">{children}</div>
      {action}
    </div>
  );
}

/** One of five, always the same for a name: a look may give cards without a picture different covers. */
export const coverOf = (name: string): number => [...name].reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % 5;

/** How wide a name runs, in Chinese characters: a Latin letter takes about half of one. Looks set long names smaller. */
export const widthOf = (name: string): number => [...name].reduce((sum, letter) => sum + (letter.codePointAt(0)! < 0x2e80 ? 0.55 : 1), 0);

/** The picture of a card, or its first letter. */
export function Avatar({ card, name, assetId, size = 40, className }: {
  card?: Pick<CharacterCard, "name" | "avatarAssetId"> | null;
  name?: string;
  assetId?: string;
  size?: number;
  className?: string;
}) {
  const url = useAssetUrl(assetId ?? card?.avatarAssetId);
  const title = name ?? card?.name ?? "";
  return (
    <span
      className={cx("avatar", !(assetId ?? card?.avatarAssetId) && title && "is-bare", className)}
      data-cover={coverOf(title)}
      style={{ "--size": `${size}px` } as React.CSSProperties}
      aria-hidden
    >
      {url ? <img src={url} alt="" loading="lazy" decoding="async" /> : title ? <span className="picture-letter">{[...title][0]}</span> : <User />}
    </span>
  );
}

/** A button that picks files. Give extensions in `accept`: phones get the open filter they need. */
export function FileButton({ accept, image, multiple, onFiles, children, ...rest }: Omit<ButtonProps, "onClick"> & {
  accept?: string;
  /** Pictures only: opens the gallery */
  image?: boolean;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button {...rest} onClick={() => input.current?.click()}>{children}</Button>
      <input
        ref={input}
        type="file"
        hidden
        multiple={multiple}
        accept={image ? "image/*" : accept && fileInputAccept(accept)}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          // The same file can be picked again.
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}

/** Everything the import reads: cards, presets, scripts and lorebooks. */
export const IMPORT_TYPES = ".png,.json,.charx,.zip,.txt";

/** A word in capitals beside or behind a heading, with one letter printed the wrong way round. For looks that print. */
export function PrintedWord({ text, turned, className }: { text: string; turned?: number; className?: string }) {
  return (
    <span className={cx("printed-word", "only-1999", className)} aria-hidden>
      {turned === undefined ? text : <>{text.slice(0, turned)}<i>{text[turned]}</i>{text.slice(turned + 1)}</>}
    </span>
  );
}

/** The head of a page: its title, a line about it, its actions. `figure` is one true number, which some looks show large. */
export function PageHead({ title, about, lead, word, turned, figure, children }: {
  title: ReactNode;
  /** A word for looks that print one under the title, and the letter of it that stands the wrong way round */
  word?: string;
  turned?: number;
  about?: ReactNode;
  lead?: ReactNode;
  figure?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      {lead}
      <div className="page-head-text">
        <h1 className="page-title">{title}</h1>
        {word && <PrintedWord text={word} turned={turned} />}
        {about && <p className="page-about">{about}</p>}
      </div>
      {figure !== undefined && <span className="page-figure only-2077" aria-hidden>{figure}</span>}
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}
