import React, { useMemo, useState } from "react";
import {
  Brain,
  Check,
  CheckCircle2,
  Loader2,
  Pin,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import type {
  ApiPreset,
  CharacterCard,
  ChatMessage,
  ChatSession,
  CurrencyRates,
  DisplayCurrency,
  MemoryAnchorCategory,
  MemoryDetailAnchor,
  ModelPriceEntry,
  Persona,
  SessionMemoryState,
  SmallModelHelperConfig,
  TokenUsage,
} from "../types/models";
import { makeId } from "../db/database";
import {
  DEFAULT_CURRENCY_RATES,
  DEFAULT_MODEL_PRICE_TABLE,
  formatUsageBriefText,
} from "../engine/billing";
import {
  MEMORY_ANCHOR_CATEGORIES,
  buildOfflineMemoryArchive,
  getArchiveCandidateMessages,
  normalizeSessionMemory,
  resolveArchiveApiPreset,
  runIncrementalMemoryArchive,
} from "../engine/memory-engine";
import { presetNeedsApiKey } from "../engine/provider-catalog";
import { AiUsageBadge } from "./AiUsageBadge";

interface MemoryPanelProps {
  session: ChatSession | null;
  card: CharacterCard | null;
  persona: Persona | null;
  messages: ChatMessage[];
  activeApiPreset: ApiPreset | null;
  smallModelConfig?: SmallModelHelperConfig | null;
  displayCurrency?: DisplayCurrency;
  currencyRates?: CurrencyRates;
  modelPriceTable?: ModelPriceEntry[];
  onUpdateMemory: (next: SessionMemoryState) => void;
  onNotify: (msg: string) => void;
}

export const MemoryPanel: React.FC<MemoryPanelProps> = ({
  session,
  card,
  persona,
  messages,
  activeApiPreset,
  smallModelConfig,
  displayCurrency = "CNY",
  currencyRates = DEFAULT_CURRENCY_RATES,
  modelPriceTable = DEFAULT_MODEL_PRICE_TABLE,
  onUpdateMemory,
  onNotify,
}) => {
  const memory = useMemo(
    () => normalizeSessionMemory(session?.memory),
    [session?.memory]
  );

  const candidates = useMemo(
    () => getArchiveCandidateMessages(messages, memory),
    [messages, memory]
  );

  const [archiving, setArchiving] = useState(false);
  const [archiveChars, setArchiveChars] = useState(0);
  const [lastArchiveUsage, setLastArchiveUsage] = useState<TokenUsage | null>(null);
  const [newFact, setNewFact] = useState("");
  const [newCategory, setNewCategory] = useState<MemoryAnchorCategory>("item_clue");
  const [showResolved, setShowResolved] = useState(false);

  if (!session || !card) {
    return (
      <div className="text-xs text-center py-8" style={{ color: "var(--muted)" }}>
        请先打开一个对话以管理防吞细节记忆库
      </div>
    );
  }

  const activeAnchors = memory.anchors.filter((a) => !a.resolved);
  const resolvedAnchors = memory.anchors.filter((a) => a.resolved);
  const nextBatch = candidates.slice(0, memory.batchSize);

  const savePatch = (patch: Partial<SessionMemoryState>) => {
    onUpdateMemory({
      ...memory,
      ...patch,
      updatedAt: Date.now(),
    });
  };

  const applyArchiveResult = (
    chapter: SessionMemoryState["chapters"][number],
    newAnchors: MemoryDetailAnchor[],
    resolvedIds: string[]
  ) => {
    const resolvedSet = new Set(resolvedIds);
    const updatedAnchors = memory.anchors.map((a) =>
      resolvedSet.has(a.id) ? { ...a, resolved: true } : a
    );
    const nextChapters = [...memory.chapters, chapter].sort(
      (a, b) => a.fromSeq - b.fromSeq
    );
    const maxArchived = Math.max(memory.archivedUpToSeq, chapter.toSeq);
    savePatch({
      archivedUpToSeq: maxArchived,
      chapters: nextChapters,
      anchors: [...newAnchors, ...updatedAnchors],
    });
  };

  const handleRunAiArchive = async () => {
    if (!nextBatch.length) {
      onNotify(
        `当前待归档楼层不足（需超过保留原文的 ${memory.keepRecentCount} 楼才可归档）。`
      );
      return;
    }
    if (
      !activeApiPreset ||
      (presetNeedsApiKey(activeApiPreset) && !activeApiPreset.apiKey.trim())
    ) {
      onNotify("当前节点未配置 API Key，已改用「0 消耗离线归档」或请先配置 API Key。");
      return;
    }
    setArchiving(true);
    setArchiveChars(0);
    try {
      const archivePreset = resolveArchiveApiPreset(activeApiPreset, smallModelConfig);
      const res = await runIncrementalMemoryArchive({
        apiPreset: archivePreset,
        cardName: card.name,
        personaName: persona?.name || "旅人",
        batchMessages: nextBatch,
        existingAnchors: memory.anchors,
        shortTermSteps: memory.shortTermSteps,
        priceTable: modelPriceTable,
        onProgress: (n) => setArchiveChars(n),
      });
      if (res.usage) {
        setLastArchiveUsage(res.usage);
      }
      applyArchiveResult(res.chapter, res.newAnchors, res.resolvedAnchorIds);
      const brief = formatUsageBriefText(res.usage, displayCurrency, currencyRates);
      onNotify(
        `🧠 已增量归档第 ${res.chapter.fromSeq + 1}-${res.chapter.toSeq + 1} 楼，新增 ${res.newAnchors.length} 条细节锚点${brief ? `（${brief}）` : ""}！`
      );
    } catch (err: unknown) {
      onNotify(
        `增量归档失败：${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setArchiving(false);
      setArchiveChars(0);
    }
  };

  const handleRunOfflineArchive = () => {
    if (!nextBatch.length) {
      onNotify(
        `当前待归档楼层不足（需超过保留原文的 ${memory.keepRecentCount} 楼）。`
      );
      return;
    }
    const res = buildOfflineMemoryArchive(
      nextBatch,
      card.name,
      persona?.name || "旅人"
    );
    applyArchiveResult(res.chapter, res.newAnchors, []);
    onNotify(
      `⚡ 已离线归档第 ${res.chapter.fromSeq + 1}-${res.chapter.toSeq + 1} 楼（提取 ${res.newAnchors.length} 条候选锚点，0 Token 消耗）。`
    );
  };

  const handleAddManualAnchor = () => {
    const trimmed = newFact.trim();
    if (!trimmed) return;
    const latestSeq =
      messages.length > 0 ? Math.max(...messages.map((m) => m.seq)) : undefined;
    const anchor: MemoryDetailAnchor = {
      id: makeId("anc"),
      category: newCategory,
      fact: trimmed,
      sourceSeq: latestSeq,
      pinned: true,
      createdAt: Date.now(),
    };
    savePatch({ anchors: [anchor, ...memory.anchors] });
    setNewFact("");
    onNotify("📌 已钉入细节锚点，后续压缩永不遗忘！");
  };

  const handleDeleteChapter = (chapterId: string) => {
    const remaining = memory.chapters.filter((c) => c.id !== chapterId);
    const nextMaxSeq = remaining.length
      ? Math.max(...remaining.map((c) => c.toSeq))
      : -1;
    savePatch({
      chapters: remaining,
      archivedUpToSeq: nextMaxSeq,
    });
    onNotify("已移除该章节并同步回退归档进度（原聊天记录完好无损）。");
  };

  return (
    <div data-memory-panel="true" className="space-y-4">
      {/* Architecture Explainer + Status Card */}
      <div
        className="p-3 rounded-xl border space-y-2.5"
        style={{
          background: memory.enabled ? "var(--accent-soft)" : "var(--surface-2)",
          borderColor: memory.enabled ? "var(--accent-border)" : "var(--border)",
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Brain className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              <span>防吞细节 · 三层无损记忆引擎</span>
            </div>
            <p className="text-[11px] mt-1 leading-relaxed" style={{ color: "var(--text-2)" }}>
              彻底告别“每 10 轮覆写总结吞掉小细节”：老章节<strong>只追加不覆写</strong>，关键物品/承诺/习性单独锁进<strong>📌 细节钉子户</strong>，近期原文全量直传。
            </p>
          </div>
          <input
            type="checkbox"
            data-memory-enable-toggle="true"
            checked={memory.enabled}
            onChange={(e) => savePatch({ enabled: e.target.checked })}
            className="mt-1 w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
            title="开启或暂停滑窗记忆压缩（关闭即恢复全量原文发送，已存记忆不丢失）"
          />
        </div>

        {/* Live Metrics Strip */}
        <div className="grid grid-cols-3 gap-1.5 text-center text-[10.5px]">
          <div
            className="py-1.5 px-1 rounded-lg border"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div className="font-bold tabular-nums" style={{ color: "var(--accent)" }}>
              {memory.archivedUpToSeq >= 0 ? `#1-#${memory.archivedUpToSeq + 1}` : "未归档"}
            </div>
            <div style={{ color: "var(--muted)" }}>已归档楼层</div>
          </div>
          <div
            className="py-1.5 px-1 rounded-lg border"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div className="font-bold tabular-nums">{memory.keepRecentCount} 楼</div>
            <div style={{ color: "var(--muted)" }}>原文保鲜窗</div>
          </div>
          <div
            className="py-1.5 px-1 rounded-lg border"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div
              className="font-bold tabular-nums"
              style={{ color: candidates.length >= memory.batchSize ? "var(--warn)" : "var(--text)" }}
            >
              {candidates.length} 楼
            </div>
            <div style={{ color: "var(--muted)" }}>待归档旧楼</div>
          </div>
        </div>

        {/* Settings row */}
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <label className="space-y-0.5">
            <span style={{ color: "var(--muted)" }}>保留近期原文楼数</span>
            <select
              value={memory.keepRecentCount}
              onChange={(e) => savePatch({ keepRecentCount: Number(e.target.value) })}
              className="atelier-input w-full px-2 py-1 text-[11px]"
            >
              <option value={8}>最近 8 楼原文</option>
              <option value={12}>最近 12 楼原文（推荐）</option>
              <option value={16}>最近 16 楼原文</option>
              <option value={20}>最近 20 楼原文</option>
            </select>
          </label>
          <label className="space-y-0.5">
            <span style={{ color: "var(--muted)" }}>每批增量归档</span>
            <select
              value={memory.batchSize}
              onChange={(e) => savePatch({ batchSize: Number(e.target.value) })}
              className="atelier-input w-full px-2 py-1 text-[11px]"
            >
              <option value={6}>每 6 楼一章</option>
              <option value={10}>每 10 楼一章（推荐）</option>
              <option value={14}>每 14 楼一章</option>
            </select>
          </label>
        </div>

        <label className="flex items-center justify-between gap-2 text-[11px] cursor-pointer pt-0.5">
          <span style={{ color: "var(--text-2)" }}>
            待归档满 {memory.batchSize} 楼时后台自动增量归档
          </span>
          <input
            type="checkbox"
            checked={memory.autoArchive}
            onChange={(e) => savePatch({ autoArchive: e.target.checked })}
            className="accent-[var(--accent)] cursor-pointer"
          />
        </label>

        {/* Action buttons */}
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            data-memory-ai-archive-btn="true"
            disabled={archiving || nextBatch.length === 0}
            onClick={handleRunAiArchive}
            className="flex-1 atelier-btn atelier-btn-primary py-1.5 text-[11.5px] disabled:opacity-45"
          >
            {archiving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> 归档中 ({archiveChars} 字)…
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" /> AI 增量归档
                {nextBatch.length > 0 ? ` (${nextBatch.length} 楼)` : ""}
              </>
            )}
          </button>
          <button
            type="button"
            data-memory-offline-archive-btn="true"
            disabled={archiving || nextBatch.length === 0}
            onClick={handleRunOfflineArchive}
            className="atelier-btn px-2.5 py-1.5 text-[11px] disabled:opacity-45"
            title="零 Token 消耗，用本地规则快速归档早期楼层与候选锚点"
          >
            <Zap className="w-3 h-3" /> 0 消耗
          </button>
        </div>

        {lastArchiveUsage && (
          <AiUsageBadge
            usage={lastArchiveUsage}
            currency={displayCurrency}
            rates={currencyRates}
            label="本次 AI 记忆归档消耗"
          />
        )}
      </div>

      {/* Section 1: Pinned Micro-Detail Anchor Vault */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <Pin className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
            <span>细节钉子户保险库 ({activeAnchors.length})</span>
          </div>
          {resolvedAnchors.length > 0 && (
            <button
              type="button"
              onClick={() => setShowResolved((v) => !v)}
              className="text-[10.5px] cursor-pointer hover:underline"
              style={{ color: "var(--muted)" }}
            >
              {showResolved ? "隐藏" : "查看"}已完结 ({resolvedAnchors.length})
            </button>
          )}
        </div>

        {/* Manual Anchor Quick Add */}
        <div
          className="p-2.5 rounded-xl border space-y-2"
          style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
        >
          <div className="flex flex-wrap gap-1">
            {MEMORY_ANCHOR_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setNewCategory(cat.id)}
                className="px-2 py-0.5 rounded-full text-[10px] font-medium cursor-pointer border transition-colors"
                style={{
                  background: newCategory === cat.id ? "var(--accent-soft)" : "var(--surface)",
                  borderColor: newCategory === cat.id ? "var(--accent-border)" : "var(--border)",
                  color: newCategory === cat.id ? "var(--accent)" : "var(--text-2)",
                }}
              >
                {cat.badge}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              data-memory-new-anchor-input="true"
              value={newFact}
              onChange={(e) => setNewFact(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddManualAnchor();
                }
              }}
              placeholder="手动钉入一条绝不能忘的小细节（如：左袖藏着鱼形药瓶）…"
              className="atelier-input flex-1 px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              data-memory-add-anchor-btn="true"
              disabled={!newFact.trim()}
              onClick={handleAddManualAnchor}
              className="atelier-btn atelier-btn-primary px-2.5 py-1.5 text-xs shrink-0 disabled:opacity-45"
            >
              <Plus className="w-3.5 h-3.5" /> 钉住
            </button>
          </div>
        </div>

        {/* Active Anchors List */}
        {activeAnchors.length === 0 ? (
          <div
            className="text-[11px] text-center py-4 rounded-xl border"
            style={{ background: "var(--surface-2)", borderColor: "var(--border)", color: "var(--muted)" }}
          >
            暂无细节锚点。归档旧楼时 AI 会自动打捞物品/承诺/习性，也可上方手动钉住！
          </div>
        ) : (
          <div className="space-y-1.5">
            {activeAnchors.map((a) => {
              const catMeta = MEMORY_ANCHOR_CATEGORIES.find((c) => c.id === a.category);
              return (
                <div
                  key={a.id}
                  data-memory-anchor-item="true"
                  className="p-2.5 rounded-xl border space-y-1.5"
                  style={{
                    background: "var(--surface-2)",
                    borderColor: a.pinned ? "var(--accent-border)" : "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-1.5 text-[10px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="px-1.5 py-0.5 rounded-md font-medium shrink-0"
                        style={{ background: "var(--surface)", color: "var(--text-2)" }}
                      >
                        {catMeta?.badge || a.category}
                      </span>
                      {typeof a.sourceSeq === "number" && (
                        <span style={{ color: "var(--muted)" }}>源自 #{a.sourceSeq + 1}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          savePatch({
                            anchors: memory.anchors.map((x) =>
                              x.id === a.id ? { ...x, pinned: !x.pinned } : x
                            ),
                          })
                        }
                        className="p-1 rounded-md cursor-pointer"
                        style={{ color: a.pinned ? "var(--accent)" : "var(--muted)" }}
                        title={a.pinned ? "已钉死（必记铁律）" : "点击钉死为必记铁律"}
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          savePatch({
                            anchors: memory.anchors.map((x) =>
                              x.id === a.id ? { ...x, resolved: true } : x
                            ),
                          })
                        }
                        className="p-1 rounded-md cursor-pointer"
                        style={{ color: "var(--success)" }}
                        title="标记为已完结/已兑现（不再占 Prompt Token）"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          savePatch({
                            anchors: memory.anchors.filter((x) => x.id !== a.id),
                          })
                        }
                        className="p-1 rounded-md cursor-pointer"
                        style={{ color: "var(--danger)" }}
                        title="删除锚点"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={a.fact}
                    onChange={(e) =>
                      savePatch({
                        anchors: memory.anchors.map((x) =>
                          x.id === a.id ? { ...x, fact: e.target.value } : x
                        ),
                      })
                    }
                    className="atelier-input w-full p-2 text-[11.5px] leading-relaxed"
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Resolved Anchors (collapsible) */}
        {showResolved && resolvedAnchors.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {resolvedAnchors.map((a) => (
              <div
                key={a.id}
                className="px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-[11px] opacity-65"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <span className="line-through truncate flex-1">{a.fact}</span>
                <button
                  type="button"
                  onClick={() =>
                    savePatch({
                      anchors: memory.anchors.map((x) =>
                        x.id === a.id ? { ...x, resolved: false } : x
                      ),
                    })
                  }
                  className="text-[10.5px] cursor-pointer shrink-0 inline-flex items-center gap-0.5"
                  style={{ color: "var(--accent)" }}
                >
                  <RotateCcw className="w-3 h-3" /> 恢复
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 1.5: Auto-Captured 1-Step Short-Term Beats (0-Token) */}
      {(memory.shortTermSteps?.length || 0) > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-semibold flex items-center justify-between">
            <span>📝 逐歩短期记忆（1 步 = 1 条 · 0 消耗自动抓取）</span>
            <span className="text-[10px]" style={{ color: "var(--muted)" }}>
              最近 {memory.shortTermSteps?.length} 步
            </span>
          </div>
          <div
            className="p-2.5 rounded-xl border space-y-1 max-h-40 overflow-y-auto text-[11px]"
            style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
          >
            {(memory.shortTermSteps || [])
              .slice()
              .reverse()
              .map((st) => (
                <div key={st.seq} className="leading-snug flex items-start gap-1.5">
                  <span
                    className="font-mono text-[10px] px-1 py-0.2 rounded shrink-0 mt-0.5"
                    style={{ background: "var(--surface)", color: "var(--accent)" }}
                  >
                    #{st.seq + 1}
                  </span>
                  <span style={{ color: "var(--text-2)" }}>{st.summary}</span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Section 2: Append-Only Long-Term Chapters */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
            <span>长期增量章节线 ({memory.chapters.length})</span>
          </div>
          {memory.chapters.length > 0 && (
            <button
              type="button"
              onClick={() => {
                savePatch({ chapters: [], archivedUpToSeq: -1 });
                onNotify("已清空章节归档并恢复全量原文发送（细节锚点已保留）。");
              }}
              className="text-[10.5px] cursor-pointer hover:underline"
              style={{ color: "var(--danger)" }}
            >
              重置章节
            </button>
          )}
        </div>

        {memory.chapters.length === 0 ? (
          <div
            className="text-[11px] text-center py-4 rounded-xl border"
            style={{ background: "var(--surface-2)", borderColor: "var(--border)", color: "var(--muted)" }}
          >
            尚未生成归档章节。对话超过 {memory.keepRecentCount} 楼后，可点上方一键增量归档。
          </div>
        ) : (
          <div className="space-y-2">
            {memory.chapters.map((ch, idx) => (
              <div
                key={ch.id}
                data-memory-chapter-item="true"
                className="p-3 rounded-xl border space-y-2"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold shrink-0"
                      style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                    >
                      第 {ch.fromSeq + 1}-{ch.toSeq + 1} 楼
                    </span>
                    <input
                      value={ch.title}
                      onChange={(e) =>
                        savePatch({
                          chapters: memory.chapters.map((x) =>
                            x.id === ch.id ? { ...x, title: e.target.value } : x
                          ),
                        })
                      }
                      className="bg-transparent text-xs font-semibold outline-none flex-1 min-w-0"
                      placeholder={`章节 ${idx + 1}`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteChapter(ch.id)}
                    className="p-1 cursor-pointer shrink-0"
                    style={{ color: "var(--danger)" }}
                    title="移除该章节"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={ch.summary}
                  onChange={(e) =>
                    savePatch({
                      chapters: memory.chapters.map((x) =>
                        x.id === ch.id ? { ...x, summary: e.target.value } : x
                      ),
                    })
                  }
                  className="atelier-input w-full p-2 text-[11.5px] leading-relaxed"
                />
                {ch.relationshipDelta && (
                  <div
                    className="text-[10.5px] px-2 py-1 rounded-lg"
                    style={{ background: "var(--surface)", color: "var(--text-2)" }}
                  >
                    关系推进：{ch.relationshipDelta}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
