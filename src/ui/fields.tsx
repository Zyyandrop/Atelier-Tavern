import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from "react";
import { cx } from "./cx";
import { glide } from "./presence";

/** A label above a control, with a line of help or an error below it. */
export function Field({ label, help, error, action, htmlFor, children }: {
  label: ReactNode;
  help?: ReactNode;
  error?: ReactNode;
  /** Stands at the end of the label line */
  action?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <div className="field-head">
        <label className="field-label" htmlFor={htmlFor}>{label}</label>
        {action}
      </div>
      {children}
      {error ? <p className="field-error" role="alert">{error}</p> : help && <p className="field-help">{help}</p>}
    </div>
  );
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & {
  value: string;
  onChange: (value: string) => void;
  mono?: boolean;
  ref?: Ref<HTMLInputElement>;
};

export function TextInput({ value, onChange, mono, className, ...rest }: InputProps) {
  return (
    <input
      type="text"
      {...rest}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cx("input", mono && "mono", className)}
    />
  );
}

type AreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> & {
  value: string;
  onChange: (value: string) => void;
  mono?: boolean;
  /** Grows with the text up to this many rows */
  maxRows?: number;
  ref?: Ref<HTMLTextAreaElement>;
};

export function TextArea({ value, onChange, mono, maxRows = 16, rows = 3, className, ref, ...rest }: AreaProps) {
  const own = useRef<HTMLTextAreaElement | null>(null);
  const [width, setWidth] = useState(0);
  // In a window that is not open yet it has no size. Another width breaks lines elsewhere.
  useEffect(() => {
    if (!own.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(own.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const area = own.current;
    if (!area?.offsetWidth) return;
    const style = getComputedStyle(area);
    const line = parseFloat(style.lineHeight) || 22;
    const extra = area.offsetHeight - area.clientHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const before = area.style.height ? area.offsetHeight : 0;
    area.style.height = "auto";
    area.style.height = `${Math.min(area.scrollHeight + area.offsetHeight - area.clientHeight, line * maxRows + extra)}px`;
    // Several lines at once are no typing: a template, a draft, a text that was pasted
    if (area.offsetHeight - before > line * 2.5 || before - area.offsetHeight > line * 2.5) glide(area, before);
  }, [value, maxRows, width]);
  return (
    <textarea
      {...rest}
      rows={rows}
      ref={(node) => {
        own.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cx("input", "textarea", mono && "mono", className)}
    />
  );
}

/**
 * A field that saves what was typed when the player leaves it, pauses or puts the app away.
 * Use it for anything that is written to the database.
 */
export function useSavedText(saved: string, save: (value: string) => void, delay = 700) {
  const [text, setText] = useState(saved);
  const latest = useRef({ text, saved, save });
  latest.current = { text, saved, save };
  const dirty = useRef(false);
  const flush = () => {
    if (!dirty.current) return;
    dirty.current = false;
    if (latest.current.text !== latest.current.saved) latest.current.save(latest.current.text);
  };
  useEffect(() => {
    if (!dirty.current) setText(saved);
  }, [saved]);
  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(flush, delay);
    return () => clearTimeout(timer);
  }, [text, delay]);
  useEffect(() => {
    // A phone may end an app in the background without another word.
    const onHide = () => document.hidden && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, []);
  return {
    value: text,
    onChange: (value: string) => {
      dirty.current = true;
      setText(value);
    },
    onBlur: flush,
  };
}

/** A number that may be empty while it is typed. Keeps to its limits on leaving. */
export function NumberInput({ value, onChange, min, max, step, allowEmpty, className, ...rest }: Omit<
  InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "min" | "max"
> & {
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  allowEmpty?: boolean;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => setText(value === null ? "" : String(value)), [value]);
  const commit = () => {
    const parsed = text.trim() === "" ? null : Number(text);
    if (parsed === null && allowEmpty) return onChange(null);
    if (parsed === null || !Number.isFinite(parsed)) return setText(value === null ? "" : String(value));
    const next = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, parsed));
    setText(String(next));
    if (next !== value) onChange(next);
  };
  return (
    <input
      {...rest}
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      className={cx("input", "input-number", className)}
    />
  );
}

/** A setting that is on or off. The whole line can be tapped. */
export function Switch({ checked, onChange, label, help, disabled }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  help?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label className={cx("switch-row", disabled && "is-disabled")}>
      <span className="switch-text">
        <span className="switch-label">{label}</span>
        {help && <span id={id} className="field-help">{help}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="switch"
        checked={checked}
        disabled={disabled}
        aria-describedby={help ? id : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

export function Checkbox({ checked, onChange, children, disabled }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={cx("check-row", disabled && "is-disabled")}>
      <input
        type="checkbox"
        className="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}

export interface Option<T extends string | number> {
  value: T;
  label: ReactNode;
  help?: ReactNode;
}

/** One of a few, side by side. For two to five short words. */
export function Segmented<T extends string | number>({ value, options, onChange, label }: {
  value: T;
  options: ReadonlyArray<Option<T>>;
  onChange: (value: T) => void;
  /** Read aloud */
  label: string;
}) {
  const at = options.findIndex((o) => o.value === value);
  const move = (by: number) => onChange(options[(at + by + options.length) % options.length].value);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="segmented"
      style={{ "--count": options.length, "--at": Math.max(0, at) } as React.CSSProperties}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") move(1);
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") move(-1);
        else return;
        e.preventDefault();
        const group = e.currentTarget;
        requestAnimationFrame(() => group.querySelector<HTMLElement>("[aria-checked=true]")?.focus());
      }}
    >
      {at >= 0 && <span className="segmented-mark" aria-hidden />}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value || (at < 0 && o === options[0]) ? 0 : -1}
          onClick={() => onChange(o.value)}
          className="segmented-item"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** One of several, each with a line about it. */
export function Choices<T extends string | number>({ value, options, onChange, label }: {
  value: T;
  options: ReadonlyArray<Option<T>>;
  onChange: (value: T) => void;
  label: string;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="choices">
      {options.map((o) => (
        <label key={o.value} className="choice">
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} className="radio" />
          <span className="choice-text">
            <span className="choice-label">{o.label}</span>
            {o.help && <span className="field-help">{o.help}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}

export function Select<T extends string>({ value, options, onChange, label, id, className }: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string; group?: string }>;
  onChange: (value: T) => void;
  label?: string;
  id?: string;
  className?: string;
}) {
  const groups = [...new Set(options.map((o) => o.group))];
  const items = (group?: string) =>
    options.filter((o) => o.group === group).map((o) => <option key={o.value} value={o.value}>{o.label}</option>);
  return (
    <span className={cx("select", className)}>
      <select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {groups.map((group) =>
          group ? <optgroup key={group} label={group}>{items(group)}</optgroup> : items(group)
        )}
      </select>
    </span>
  );
}

export function Slider({ value, onChange, min, max, step, label, format = String }: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  label: string;
  format?: (value: number) => string;
}) {
  const share = (value - min) / (max - min);
  return (
    <div className="slider-row">
      <input
        type="range"
        className="slider"
        aria-label={label}
        aria-valuetext={format(value)}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ "--share": share } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output className="slider-value">{format(value)}</output>
    </div>
  );
}

export const useFieldId = useId;
