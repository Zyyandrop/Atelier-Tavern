import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Layers } from "lucide-react";
import type { ExtractedStateBlock } from "../engine/regex-pipeline";
import type { ThemeMode } from "../types/models";

interface ShadowStatePanelProps {
  blocks: ExtractedStateBlock[];
  theme: ThemeMode;
  defaultOpen?: boolean;
}

function ShadowHost({
  html,
  isPlainText,
  theme,
}: {
  html: string;
  isPlainText: boolean;
  theme: ThemeMode;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
    const textColor = theme === "dark" ? "#e5e7eb" : "#1f2937";
    const mutedColor = theme === "dark" ? "#9ca3af" : "#6b7280";
    const borderColor = theme === "dark" ? "rgba(255,255,255,0.1)" : "rgba(15,23,42,0.1)";

    const baseCss = `<style>
      :host {
        display: block;
        color: ${textColor};
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
        font-size: 12.5px;
        line-height: 1.55;
      }
      * { box-sizing: border-box; max-width: 100%; }
      pre {
        margin: 0;
        white-space: pre-wrap;
        word-break: break-word;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12px;
        color: ${textColor};
      }
      table { width: 100%; border-collapse: collapse; }
      td, th { padding: 4px 8px; border-bottom: 1px solid ${borderColor}; text-align: left; }
      small { font-size: max(12px, 0.875em); }
      .stat-panel .stat-grid label { font-size: 12px; }
      small, .muted { color: ${mutedColor}; }
    </style>`;

    if (isPlainText) {
      const escaped = html
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      shadow.innerHTML = `${baseCss}<pre>${escaped}</pre>`;
    } else {
      shadow.innerHTML = `${baseCss}${html}`;
    }
  }, [html, isPlainText, theme]);

  return <div ref={hostRef} className="w-full overflow-x-auto" />;
}

export const ShadowStatePanel: React.FC<ShadowStatePanelProps> = ({
  blocks,
  theme,
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen);

  if (!blocks.length) return null;

  return (
    <div
      className="mt-3 rounded-xl border transition-colors"
      style={{
        background: "var(--surface-2)",
        borderColor: "var(--border)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2 t-body font-medium cursor-pointer select-none"
        style={{ color: "var(--text-2)" }}
      >
        <span className="inline-flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
          <span>
            {blocks.length === 1 ? blocks[0].label : `场景状态面板（${blocks.length} 项）`}
          </span>
          <span
            className="t-meta px-1.5 py-0.5 rounded-full"
            style={{
              background: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            Shadow DOM 隔离
          </span>
        </span>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>

      {open && (
        <div
          className="px-3.5 pb-3 pt-2 border-t space-y-3"
          style={{ borderColor: "var(--border)" }}
        >
          {blocks.map((block, idx) => (
            <div key={idx}>
              {blocks.length > 1 && (
                <div
                  className="t-note font-medium mb-1.5"
                  style={{ color: "var(--muted)" }}
                >
                  {block.label}
                </div>
              )}
              <ShadowHost
                html={block.html}
                isPlainText={block.isPlainText}
                theme={theme}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
