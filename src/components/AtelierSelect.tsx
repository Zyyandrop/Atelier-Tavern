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
  title = "请选择",
  disabled = false,
  className = "",
  dataTestId,
}: AtelierSelectProps<T>) {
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
        data-atelier-select={dataTestId}
        onClick={() => !disabled && setOpen(true)}
        className={`atelier-input w-full min-w-0 max-w-full px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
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
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4 anim-fade-in"
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[440px] max-h-[75dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden anim-sheet-up sm:anim-modal-pop"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div
              className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ borderColor: "var(--border)" }}
            >
              <span className="text-xs font-semibold truncate">{title}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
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
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border text-left flex items-start justify-between gap-2.5 cursor-pointer anim-press"
                    style={{
                      background: isSel ? "var(--accent-soft)" : "var(--surface-2)",
                      borderColor: isSel ? "var(--accent)" : "var(--border)",
                      color: isSel ? "var(--accent)" : "var(--text)",
                    }}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold leading-snug">
                          {opt.label}
                        </span>
                        {opt.badge && (
                          <span
                            className="text-[9.5px] px-1.5 py-0.5 rounded-full font-medium"
                            style={{
                              background: isSel ? "var(--accent)" : "var(--surface)",
                              color: isSel ? "#ffffff" : "var(--muted)",
                            }}
                          >
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      {opt.desc && (
                        <div
                          className="text-[11px] leading-snug"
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
                        color: "#ffffff",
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
