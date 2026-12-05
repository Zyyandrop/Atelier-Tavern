import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { ExtractedStateBlock } from "../engine/regex-pipeline";
import { useUiLanguage } from "./UiLanguage";

function ShadowHost({ html, isPlainText }: Pick<ExtractedStateBlock, "html" | "isPlainText">) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
    const baseCss = `<style>
      :host {
        display: block;
        color: var(--text-2);
        font: 13px/1.55 var(--font-ui);
      }
      * { box-sizing: border-box; max-width: 100%; }
      pre {
        margin: 0;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        font: inherit;
      }
      table { width: 100%; border-collapse: collapse; }
      td, th { padding: 4px 8px; border-bottom: 1px solid var(--border); text-align: left; }
      td { font-variant-numeric: tabular-nums; }
      small { font-size: max(12px, 0.875em); }
      .stat-panel .stat-grid label { font-size: 12.5px; }
      small, .muted { color: var(--muted); }
    </style>`;

    if (isPlainText) {
      const escaped = html
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      shadow.innerHTML = baseCss + "<pre>" + escaped + "</pre>";
    } else {
      shadow.innerHTML = baseCss + html;
    }
  }, [html, isPlainText]);

  return <div ref={hostRef} className="w-full overflow-x-auto" />;
}

export function ShadowStatePanel({ blocks }: { blocks: ExtractedStateBlock[] }) {
  const { t } = useUiLanguage();
  const [open, setOpen] = useState(false);
  if (!blocks.length) return null;

  return (
    <div className="reading-disclosure">
      <button type="button" onClick={() => setOpen(current => !current)} aria-expanded={open}
        className="reading-disclosure-trigger">
        {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        {t("状态", "Status")}{blocks.length > 1 && " · " + blocks.length}
      </button>
      {open && (
        <div className="reading-disclosure-body space-y-3">
          {blocks.map((block, idx) => (
            <div key={idx}>
              <p className="t-note font-medium mb-1.5 text-[var(--muted)]">{block.label}</p>
              <ShadowHost html={block.html} isPlainText={block.isPlainText} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
