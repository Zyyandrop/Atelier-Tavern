import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cx } from "./cx";

type Native = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">;

export interface ButtonProps extends Native {
  /**
   * primary: the one thing to do next, at most one per view. quiet: everything
   * else. plain: words only. danger: deletes.
   */
  kind?: "primary" | "quiet" | "plain" | "danger";
  size?: "small" | "normal" | "large";
  icon?: ReactNode;
  busy?: boolean;
  wide?: boolean;
  /** One word in capitals under the label, for looks that print one. Not read aloud, not shown in English */
  word?: string;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  kind = "quiet", size = "normal", icon, busy, wide, word, className, children, disabled, ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx("btn", `btn-${kind}`, `btn-${size}`, wide && "btn-wide", className)}
    >
      {busy ? <span className="spinner" aria-hidden /> : icon}
      {children !== undefined && <span className="btn-label">{children}</span>}
      {word && <span className="btn-word only-1999" aria-hidden>{word}</span>}
    </button>
  );
}

export interface IconButtonProps extends Native {
  /** Says what it does: read aloud, and shown on hover */
  label: string;
  /** For a switch: whether it is on */
  pressed?: boolean;
  size?: "small" | "normal";
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({ label, pressed, size = "normal", className, children, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      {...rest}
      className={cx("icon-btn", size === "small" && "icon-btn-small", className)}
    >
      {children}
    </button>
  );
}
