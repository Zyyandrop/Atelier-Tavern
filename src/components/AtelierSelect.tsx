import { useUiLanguage } from "./UiLanguage";
import React, { useEffect, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";

export interface AtelierSelectOption<T extends string = string> {
  value: T;
  label: string;
  desc?: string;
  badge?: string;
}

interface AtelierSelectProps<T extends string = string> {
  value: T;
  options: Array<AtelierSelectOption<T>>;
  onChange: (value: T) => void;
  title?: string;
  disabled?: boolean;
  className?: string;
  dataTestId?: string;
}

/**
 * Custom Apple-style glassmorphic selector sheet/modal that replaces ugly native Android
 * WebView <select> dark radio dialogs and prevents long option text from overflowing cards.
 */
export function AtelierSelect<T extends string = string>({
  value,
  options,
  onChange,
  title,
  disabled = false,
  className = "",
  dataTestId,
}: AtelierSelectProps<T>) {
  const { t } = useUiLanguage();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        data-atelier-select={dataTestId}
        onClick={() => !disabled && setOpen(true)}
        className={`atelier-input w-full min-w-0 max-w-full px-2.5 py-1.5 t-body flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      >
        <span className="truncate min-w-0 flex-1 font-medium">
          {selected?.label || value}
        </span>
        <ChevronDown
          className="w-3.5 h-3.5 shrink-0 transition-transform"
          style={{
            color: "var(--muted)",
            transform: open ? "rotate(180deg)" : "none",
          }}
        />
      </button>

      {open && (
        <div
          className="modal-overlay fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 anim-fade-in"
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="modal-surface w-full sm:max-w-[440px] max-h-[75dvh] flex flex-col border overflow-hidden anim-sheet-up sm:anim-modal-pop"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div
              className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ borderColor: "var(--border)" }}
            >
              <span className="t-title truncate">{title ?? t("请选择", "Choose an option")}</span>
              <button
                type="button"
                aria-label={t("关闭", "Close")}
                onClick={() => setOpen(false)}
                className="modal-close"
                style={{ color: "var(--muted)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-2.5 space-y-1.5 overflow-y-auto min-h-0">
              {options.map((opt) => {
                const isSel = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    aria-pressed={isSel}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border text-left flex items-start justify-between gap-2.5 cursor-pointer anim-press"
                    style={{
                      background: isSel ? "var(--accent-soft)" : "var(--surface-2)",
                      borderColor: isSel ? "var(--accent)" : "var(--border-strong)",
                      color: isSel ? "var(--accent)" : "var(--text)",
                    }}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="t-body font-semibold">
                          {opt.label}
                        </span>
                        {opt.badge && (
                          <span
                            className="card-label"
                          >
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      {opt.desc && (
                        <div
                          className="t-note"
                          style={{ color: "var(--muted)" }}
                        >
                          {opt.desc}
                        </div>
                      )}
                    </div>
                    <span
                      className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 border"
                      style={{
                        background: isSel ? "var(--accent)" : "transparent",
                        borderColor: isSel ? "var(--accent)" : "var(--border-strong)",
                        color: "var(--on-accent)",
                      }}
                    >
                      {isSel && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
