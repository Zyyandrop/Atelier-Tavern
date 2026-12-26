import { useContext, useRef, useState } from "react";
import { formatTokenCount, normalizeTokenUsage, shortProviderName } from "../../engine/billing";
import type { ExtractedHiddenNote, ExtractedStateBlock } from "../../engine/regex-pipeline";
import { useFeature } from "../../modes/features";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { MessageSwipe, TokenUsage, ToolActivityRecord, WebCitation } from "../../types/models";
import { Disclosure, HtmlFragment, Popover, useUiLanguage } from "../../ui";
import { DisplayContext, showThinking } from "./display";
import { Prose } from "./prose";
import { selectMoney } from "./room";

/* What stands around the text of a reply. Each part is there only when it has something to say. */

export function Reasoning({ text, name, live }: { text?: string; name: string; live?: boolean }) {
  const { t, language } = useUiLanguage();
  const rules = useContext(DisplayContext);
  const [open, setOpen] = useState(false);
  if (!useFeature("chat.reasoning") || !text?.trim()) return null;
  const length = text.length.toLocaleString(language);
  return (
    <Disclosure
      className="turn-extra turn-reasoning"
      open={open}
      onToggle={setOpen}
      title={live ? t("正在思考", "Thinking") : t("思考过程", "Reasoning")}
      meta={t(`${length} 字`, `${length} characters`)}
    >
      {open && <Prose className="turn-aside" text={showThinking(text, rules, name)} />}
    </Disclosure>
  );
}

export function HiddenNotes({ notes }: { notes: ExtractedHiddenNote[] }) {
  const { t } = useUiLanguage();
  if (!useFeature("chat.rawBlocks") || !notes.length) return null;
  return (
    <Disclosure
      className="turn-extra turn-hidden"
      title={t("隐藏块原文", "Hidden blocks")}
      meta={notes.length > 1 ? notes.length : undefined}
    >
      {notes.map((note, i) => (
        <div key={i} className="turn-hidden-note">
          <p className="field-help">{note.label}</p>
          <pre className="mono">{note.content}</pre>
        </div>
      ))}
    </Disclosure>
  );
}

const STATE_KEY = "atelier-status-open";

/**
 * The status panels a card or a script draws. Whoever keeps the one of the last
 * reply open finds the next one open too.
 */
export function StatePanels({ blocks, last }: { blocks: ExtractedStateBlock[]; last: boolean }) {
  const { t } = useUiLanguage();
  const [open, setOpen] = useState(() => last && Boolean(localStorage.getItem(STATE_KEY)));
  if (!blocks.length) return null;
  const single = blocks.length === 1;
  return (
    <Disclosure
      className="turn-extra turn-state"
      open={open}
      onToggle={(next) => {
        setOpen(next);
        if (last) localStorage.setItem(STATE_KEY, next ? "1" : "");
      }}
      title={t("状态", "Status")}
      meta={single ? undefined : blocks.length}
    >
      {blocks.map((block, i) => (
        <div key={i} className="turn-state-block">
          {!single && <p className="field-help">{block.label}</p>}
          <HtmlFragment html={block.html} isPlainText={block.isPlainText} />
        </div>
      ))}
    </Disclosure>
  );
}

export function ToolActivity({ items }: { items?: ToolActivityRecord[] }) {
  const { t } = useUiLanguage();
  if (!useFeature("chat.webAndTools") || !items?.length) return null;
  return (
    <ul className="turn-extra turn-activity" aria-label={t("用过的工具", "Tools used")}>
      {items.map((item, i) => (
        <li key={i}>
          <span>{item.label}</span>
          {item.summary && <span className="turn-quiet">{item.summary}</span>}
          {item.status === "error" && <span className="turn-failed">{t("失败", "failed")}</span>}
        </li>
      ))}
    </ul>
  );
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function Sources({ items }: { items?: WebCitation[] }) {
  const { t } = useUiLanguage();
  if (!items?.length) return null;
  return (
    <Disclosure className="turn-extra turn-sources" title={t("网上的来源", "Web sources")} meta={items.length}>
      <ol>
        {items.map((item, i) => (
          <li key={i}>
            {/^https?:/i.test(item.url)
              ? <a href={item.url} target="_blank" rel="noopener noreferrer nofollow">{item.title || item.url}</a>
              : item.title}
            <span className="turn-quiet">{hostOf(item.url)}</span>
          </li>
        ))}
      </ol>
    </Disclosure>
  );
}

function CostLine({ raw }: { raw: TokenUsage }) {
  const { t, language } = useUiLanguage();
  const { modelPriceTable } = useStore(selectSettings);
  const money = useStore(selectMoney);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const u = normalizeTokenUsage(raw, { priceTable: modelPriceTable });
  const count = (n: number) => n.toLocaleString(language);
  const rows: Array<[string, string] | false> = [
    [t("由谁处理", "Handled by"), u.providerName || t("直连", "Direct")],
    [t("输入", "Input"), count(u.promptTokens)],
    u.cachedTokens > 0 && [t("其中来自缓存", "From the cache"), count(u.cachedTokens)],
    u.cacheWriteTokens > 0 && [t("写入缓存", "Written to the cache"), count(u.cacheWriteTokens)],
    [t("输出", "Output"), count(u.completionTokens)],
    Boolean(u.estimatedSavedPct) && [t("缓存省下的输入费", "Input saved by the cache"), `${u.estimatedSavedPct}%`],
    [t("费用", "Cost"), money(u.costUsd, u.isEstimatedCost)],
    [t("美元原价", "In US dollars"), `$${(u.costUsd ?? 0).toFixed(5)}`],
  ];
  return (
    <>
      <button ref={ref} type="button" className="turn-cost figure" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{money(u.costUsd, u.isEstimatedCost)}</span>
        <span>{t("入", "in")} {formatTokenCount(u.promptTokens)}</span>
        <span>{t("出", "out")} {formatTokenCount(u.completionTokens)}</span>
        {u.providerName && <span>{shortProviderName(u.providerName)}</span>}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} label={t("这一条的费用", "Cost of this reply")} className="cost-pop">
        <dl className="facts">
          {rows.map((row) => row && <div key={row[0]}><dt>{row[0]}</dt><dd className="figure">{row[1]}</dd></div>)}
        </dl>
        <p className="field-help">
          {u.isEstimatedCost
            ? t("按本机的价格表估算。", "Estimated from the price table on this device.")
            : t("接口报来的实际费用。", "The actual cost, as the provider reports it.")}
        </p>
      </Popover>
    </>
  );
}

/** Small print under a reply: what it cost and, for developers, why this model wrote it. */
export function SmallPrint({ swipe }: { swipe: MessageSwipe }) {
  const { t } = useUiLanguage();
  const { showMessageCostBar } = useStore(selectSettings);
  const costs = useFeature("chat.costs") && showMessageCostBar && swipe.usage;
  const routed = useFeature("chat.routing") && swipe.routedModel;
  if (!costs && !routed) return null;
  return (
    <div className="turn-print">
      {costs && <CostLine raw={costs} />}
      {routed && (
        <p className="turn-routing">
          {t(`智能分流：${routed}`, `Routed to ${routed}`)}{swipe.routedReason && ` · ${swipe.routedReason}`}
        </p>
      )}
    </div>
  );
}
