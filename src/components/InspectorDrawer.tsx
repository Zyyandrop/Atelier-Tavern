import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Brain,
  Code2,
  Eye,
  FileJson,
  GripVertical,
  Image as ImageIcon,
  Languages,
  ListOrdered,
  Loader2,
  Lock,
  Plus,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  Wand2,
  X,
} from "lucide-react";
import type {
  ApiPreset,
  AssembledPromptPreview,
  CharacterCard,
  ChatMessage,
  ChatSession,
  ContentRating,
  LorebookEntry,
  Persona,
  PromptBlock,
  PromptPreset,
  RegexScript,
  SessionMemoryState,
  SmallModelHelperConfig,
} from "../types/models";
import { makeId } from "../db/database";
import { translateTextToLiteraryChinese } from "../engine/llm-client";
import { isSealedCard } from "../engine/card-crypto";
import { PersonaAiHelper } from "./PersonaAiHelper";
import { MemoryPanel } from "./MemoryPanel";

export type InspectorTab =
  | "card"
  | "memory"
  | "lorebook"
  | "regex"
  | "prompt"
  | "persona"
  | "debug";

interface InspectorDrawerProps {
  card: CharacterCard | null;
  session?: ChatSession | null;
  messages?: ChatMessage[];
  requestedTab?: InspectorTab | null;
  onUpdateSessionMemory?: (next: SessionMemoryState) => void;
  lorebooks: LorebookEntry[];
  regexScripts: RegexScript[];
  personas: Persona[];
  activePersonaId: string;
  promptPreset: PromptPreset | null;
  activeApiPreset: ApiPreset | null;
  smallModelConfig?: SmallModelHelperConfig | null;
  contentRating: ContentRating;
  onChangeContentRating: (rating: ContentRating) => void;
  contextPreview: AssembledPromptPreview | null;
  onClose: () => void;
  onUpdateCard: (updated: CharacterCard) => void;
  onSaveLorebook: (entry: LorebookEntry) => void;
  onDeleteLorebook: (id: string) => void;
  onSaveRegex: (script: RegexScript) => void;
  onDeleteRegex: (id: string) => void;
  onUpdatePromptPreset: (preset: PromptPreset) => void;
  onSavePersona: (persona: Persona) => void;
  onDeletePersona: (id: string) => void;
  onSelectPersona: (id: string) => void;
  onExportPng: (cardId: string) => void;
  onExportJson: (cardId: string) => void;
  onAddGreetingToSession: (greetingText: string) => void;
  onNotify: (msg: string) => void;
}

export const InspectorDrawer: React.FC<InspectorDrawerProps> = ({
  card,
  session,
  messages = [],
  requestedTab,
  onUpdateSessionMemory,
  lorebooks,
  regexScripts,
  personas,
  activePersonaId,
  promptPreset,
  activeApiPreset,
  smallModelConfig,
  contentRating,
  onChangeContentRating,
  contextPreview,
  onClose,
  onUpdateCard,
  onSaveLorebook,
  onDeleteLorebook,
  onSaveRegex,
  onDeleteRegex,
  onUpdatePromptPreset,
  onSavePersona,
  onDeletePersona,
  onSelectPersona,
  onExportPng,
  onExportJson,
  onAddGreetingToSession,
  onNotify,
}) => {
  const [tab, setTab] = useState<InspectorTab>(requestedTab || "card");
  useEffect(() => {
    if (requestedTab) setTab(requestedTab);
  }, [requestedTab]);
  const [personaAiOpen, setPersonaAiOpen] = useState(false);
  const [loreScope, setLoreScope] = useState<"card" | "global">("card");
  const [regexScope, setRegexScope] = useState<"card" | "global">("card");
  const [translatingIdx, setTranslatingIdx] = useState<number | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [showRawPayload, setShowRawPayload] = useState(false);

  const cardSealed = isSealedCard(card);

  const visibleLorebooks = useMemo(() => {
    return lorebooks
      .filter((e) => (loreScope === "global" ? e.cardId === null : e.cardId === card?.id))
      .sort((a, b) => b.order - a.order);
  }, [lorebooks, loreScope, card?.id]);

  const visibleRegex = useMemo(() => {
    return regexScripts
      .filter((r) => (regexScope === "global" ? r.cardId === null : r.cardId === card?.id))
      .sort((a, b) => a.order - b.order);
  }, [regexScripts, regexScope, card?.id]);

  const handleTranslateGreeting = async (sourceText: string, indexMarker: number) => {
    if (!card) return;
    if (!activeApiPreset?.apiKey) {
      onNotify("请先在「设置 → API 节点」中配置 API Key 后再使用 AI 润色翻译。");
      return;
    }
    setTranslatingIdx(indexMarker);
    try {
      const translated = await translateTextToLiteraryChinese(
        activeApiPreset,
        sourceText,
        "greeting"
      );
      if (!translated) throw new Error("译文为空");
      const nextAlts = [...card.alternateGreetings, translated];
      onUpdateCard({
        ...card,
        alternateGreetings: nextAlts,
        updatedAt: Date.now(),
      });
      onAddGreetingToSession(translated);
      onNotify("已将开场白润色译为简体中文，并存为新开场白分支（可随时左右切换原文）。");
    } catch (err: unknown) {
      onNotify(`翻译失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTranslatingIdx(null);
    }
  };

  const movePromptBlock = (fromIdx: number, toIdx: number) => {
    if (!promptPreset) return;
    if (toIdx < 0 || toIdx >= promptPreset.blocks.length || fromIdx === toIdx) return;
    const nextBlocks = [...promptPreset.blocks];
    const [moved] = nextBlocks.splice(fromIdx, 1);
    nextBlocks.splice(toIdx, 0, moved);
    onUpdatePromptPreset({ ...promptPreset, blocks: nextBlocks, updatedAt: Date.now() });
  };

  const updatePromptBlock = (id: string, patch: Partial<PromptBlock>) => {
    if (!promptPreset) return;
    const nextBlocks = promptPreset.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b));
    onUpdatePromptPreset({ ...promptPreset, blocks: nextBlocks, updatedAt: Date.now() });
  };

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.ReactNode }> = [
    { id: "card", label: "角色", icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: "memory", label: "记忆", icon: <Brain className="w-3.5 h-3.5" /> },
    { id: "lorebook", label: "书库", icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: "regex", label: "正则", icon: <Code2 className="w-3.5 h-3.5" /> },
    { id: "prompt", label: "编排", icon: <ListOrdered className="w-3.5 h-3.5" /> },
    { id: "persona", label: "身份", icon: <User className="w-3.5 h-3.5" /> },
    { id: "debug", label: "预览", icon: <Eye className="w-3.5 h-3.5" /> },
  ];

  const activePersonaObj = useMemo(
    () => personas.find((p) => p.id === activePersonaId) || personas[0] || null,
    [personas, activePersonaId]
  );

  return (
    <aside
      className="h-full flex flex-col border-l"
      style={{
        background: "var(--surface)",
        borderColor: "var(--border)",
      }}
    >
      {/* Header */}
      <div
        className="px-3.5 py-3 border-b flex items-center justify-between shrink-0"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="text-xs font-semibold tracking-wide">设定与引擎工作台</div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
          style={{ color: "var(--text-2)" }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div
        className="px-1.5 pt-2 pb-1.5 border-b grid grid-cols-7 gap-0.5 shrink-0"
        style={{ borderColor: "var(--border)" }}
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            data-inspector-tab={t.id}
            onClick={() => setTab(t.id)}
            className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg text-[10px] font-medium cursor-pointer transition-colors"
            style={{
              background: tab === t.id ? "var(--accent-soft)" : "transparent",
              color: tab === t.id ? "var(--accent)" : "var(--text-2)",
            }}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
        {/* MEMORY TAB (Anti-Detail-Loss 3-Layer Memory Engine) */}
        {tab === "memory" && (
          <MemoryPanel
            session={session || null}
            card={card}
            persona={activePersonaObj}
            messages={messages}
            activeApiPreset={activeApiPreset}
            smallModelConfig={smallModelConfig}
            onUpdateMemory={(next) => onUpdateSessionMemory?.(next)}
            onNotify={onNotify}
          />
        )}

        {/* 1. CARD TAB */}
        {tab === "card" &&
          (card ? (
            <div className="space-y-3.5">
              {/* Lossless CN mode toggle (respects author's allowPlayerStyleTweak on sealed cards) */}
              {(!cardSealed || card.protection?.allowPlayerStyleTweak !== false) && (
                <div
                  className="p-3 rounded-xl border flex items-start justify-between gap-2"
                  style={{
                    background: card.englishLosslessCn ? "var(--accent-soft)" : "var(--surface-2)",
                    borderColor: card.englishLosslessCn ? "var(--accent-border)" : "var(--border)",
                  }}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold flex items-center gap-1.5">
                      <Languages className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                      <span>英文底卡 + 简体中文输出</span>
                    </div>
                    <p className="text-[11px] mt-1 leading-relaxed" style={{ color: "var(--text-2)" }}>
                      完整保留英文设定、世界书与状态标签协议，仅强制正文输出地道简体中文（去翻译腔、去总结腔）。
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={card.englishLosslessCn}
                    onChange={(e) =>
                      onUpdateCard({
                        ...card,
                        englishLosslessCn: e.target.checked,
                        updatedAt: Date.now(),
                      })
                    }
                    className="mt-1 w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
                  />
                </div>
              )}

              {cardSealed ? (
                <div
                  data-inspector-sealed-card="true"
                  className="p-3.5 rounded-xl border space-y-2.5 text-xs"
                  style={{
                    background: "var(--surface-2)",
                    borderColor: "var(--accent-border)",
                  }}
                >
                  <div className="flex items-center gap-1.5 font-semibold" style={{ color: "var(--accent)" }}>
                    <Lock className="w-4 h-4" />
                    <span>Lv.1 作者保护卡 · 仅限本地游玩</span>
                  </div>
                  <div className="font-semibold text-sm">{card.name}</div>
                  {card.tagline && (
                    <p className="text-[11.5px] leading-relaxed" style={{ color: "var(--text-2)" }}>
                      {card.tagline}
                    </p>
                  )}
                  <div
                    className="p-2.5 rounded-lg text-[11px] leading-relaxed space-y-1"
                    style={{ background: "var(--surface)", color: "var(--text-2)" }}
                  >
                    <div>
                      本卡的核心设定、回复格式、导演规则与世界书（
                      <strong>{card.protection?.sealedLorebookCount || 0} 条</strong>
                      ）均已由原作者 AES-256-GCM 加密封包（约{" "}
                      <strong>~{card.protection?.estimatedSealedTokens || 0} tokens</strong>）。
                    </div>
                    <div>• 禁止查看原文、编辑设定与明文导出</div>
                    <div>• 游玩时可在上方正常切换模型、自设身份与回复长度</div>
                  </div>
                  {card.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {card.tags.map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded-full text-[10px]"
                          style={{ background: "var(--surface)", color: "var(--muted)" }}
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Export buttons */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onExportPng(card.id)}
                      className="flex-1 atelier-btn py-1.5 text-xs"
                    >
                      <ImageIcon className="w-3.5 h-3.5" /> 导出 PNG 原卡
                    </button>
                    <button
                      type="button"
                      onClick={() => onExportJson(card.id)}
                      className="flex-1 atelier-btn py-1.5 text-xs"
                    >
                      <FileJson className="w-3.5 h-3.5" /> 导出 V3 JSON
                    </button>
                  </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
                  角色名称
                </span>
                <input
                  value={card.name}
                  onChange={(e) =>
                    onUpdateCard({ ...card, name: e.target.value, updatedAt: Date.now() })
                  }
                  className="atelier-input w-full px-3 py-1.5 text-xs"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
                  角色设定 (Description)
                </span>
                <textarea
                  rows={5}
                  value={card.description}
                  onChange={(e) =>
                    onUpdateCard({ ...card, description: e.target.value, updatedAt: Date.now() })
                  }
                  className="atelier-input w-full p-2.5 text-xs leading-relaxed"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
                  场景与世界观 (Scenario)
                </span>
                <textarea
                  rows={3}
                  value={card.scenario}
                  onChange={(e) =>
                    onUpdateCard({ ...card, scenario: e.target.value, updatedAt: Date.now() })
                  }
                  className="atelier-input w-full p-2.5 text-xs leading-relaxed"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
                  卡片系统指令 (System Prompt)
                </span>
                <textarea
                  rows={3}
                  value={card.systemPrompt}
                  onChange={(e) =>
                    onUpdateCard({ ...card, systemPrompt: e.target.value, updatedAt: Date.now() })
                  }
                  className="atelier-input w-full p-2.5 text-xs leading-relaxed"
                />
              </label>

              {/* First Message + AI Chinese Translation */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
                    主开场白 (First Message)
                  </span>
                  <button
                    type="button"
                    disabled={translatingIdx !== null || !card.firstMes.trim()}
                    onClick={() => handleTranslateGreeting(card.firstMes, -1)}
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md cursor-pointer disabled:opacity-45"
                    style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                  >
                    {translatingIdx === -1 ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Languages className="w-3 h-3" />
                    )}
                    <span>AI 译为中文并存为新分支</span>
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={card.firstMes}
                  onChange={(e) =>
                    onUpdateCard({ ...card, firstMes: e.target.value, updatedAt: Date.now() })
                  }
                  className="atelier-input w-full p-2.5 text-xs leading-relaxed"
                />
              </div>

              {/* Alternate Greetings */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
                    备选开场白 ({card.alternateGreetings.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCard({
                        ...card,
                        alternateGreetings: [...card.alternateGreetings, ""],
                        updatedAt: Date.now(),
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    <Plus className="w-3 h-3" /> 新增分支
                  </button>
                </div>
                {card.alternateGreetings.map((g, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl border space-y-1.5"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span style={{ color: "var(--muted)" }}>分支 #{idx + 1}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={translatingIdx !== null || !g.trim()}
                          onClick={() => handleTranslateGreeting(g, idx)}
                          className="inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                          style={{ color: "var(--accent)" }}
                        >
                          {translatingIdx === idx ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Languages className="w-3 h-3" />
                          )}
                          <span>AI 译中文</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = card.alternateGreetings.filter((_, i) => i !== idx);
                            onUpdateCard({
                              ...card,
                              alternateGreetings: next,
                              updatedAt: Date.now(),
                            });
                          }}
                          className="cursor-pointer"
                          style={{ color: "var(--danger)" }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      value={g}
                      onChange={(e) => {
                        const next = [...card.alternateGreetings];
                        next[idx] = e.target.value;
                        onUpdateCard({
                          ...card,
                          alternateGreetings: next,
                          updatedAt: Date.now(),
                        });
                      }}
                      className="atelier-input w-full p-2 text-xs leading-relaxed"
                    />
                  </div>
                ))}
              </div>

                  {card.assets.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
                        内嵌资源清单 ({card.assets.length})
                      </span>
                      <div className="space-y-1">
                        {card.assets.map((a) => (
                          <div
                            key={a.assetId}
                            className="text-[11px] px-2.5 py-1.5 rounded-lg flex items-center justify-between"
                            style={{ background: "var(--surface-2)", color: "var(--text-2)" }}
                          >
                            <span className="truncate font-mono">{a.uri}</span>
                            <span className="text-[10px] uppercase shrink-0 ml-2" style={{ color: "var(--muted)" }}>
                              {a.type}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="text-xs text-center py-8" style={{ color: "var(--muted)" }}>
              当前未打开角色卡
            </div>
          ))}

        {/* 2. LOREBOOK TAB */}
        {tab === "lorebook" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div
                className="inline-flex p-0.5 rounded-lg text-[11px]"
                style={{ background: "var(--surface-2)" }}
              >
                <button
                  type="button"
                  onClick={() => setLoreScope("card")}
                  className="px-2.5 py-1 rounded-md font-medium cursor-pointer"
                  style={{
                    background: loreScope === "card" ? "var(--surface)" : "transparent",
                    color: loreScope === "card" ? "var(--text)" : "var(--muted)",
                  }}
                >
                  角色世界书
                </button>
                <button
                  type="button"
                  onClick={() => setLoreScope("global")}
                  className="px-2.5 py-1 rounded-md font-medium cursor-pointer"
                  style={{
                    background: loreScope === "global" ? "var(--surface)" : "transparent",
                    color: loreScope === "global" ? "var(--text)" : "var(--muted)",
                  }}
                >
                  全局世界书
                </button>
              </div>
              {!(loreScope === "card" && cardSealed) && (
                <button
                  type="button"
                  onClick={() =>
                    onSaveLorebook({
                      id: makeId("lb"),
                      cardId: loreScope === "global" ? null : card?.id || null,
                      title: "新世界书条目",
                      content: "",
                      mode: "keyword",
                      keys: ["关键词"],
                      useRegex: false,
                      caseSensitive: false,
                      scanDepth: 4,
                      order: 100,
                      position: "before_char",
                      depth: 2,
                      role: "system",
                      sticky: 0,
                      cooldown: 0,
                      enabled: true,
                      updatedAt: Date.now(),
                    })
                  }
                  className="atelier-btn atelier-btn-primary px-2.5 py-1 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> 新增条目
                </button>
              )}
            </div>

            {loreScope === "card" && cardSealed ? (
              <div
                data-inspector-sealed-lorebook="true"
                className="p-3.5 rounded-xl border text-xs space-y-2 leading-relaxed"
                style={{ background: "var(--surface-2)", borderColor: "var(--accent-border)" }}
              >
                <div className="font-semibold flex items-center gap-1.5" style={{ color: "var(--accent)" }}>
                  <Lock className="w-3.5 h-3.5" />
                  <span>角色世界书已加密保护（共 {card?.protection?.sealedLorebookCount || 0} 条）</span>
                </div>
                <p className="text-[11px]" style={{ color: "var(--text-2)" }}>
                  本卡绑定的世界书词条均已由作者加密封包，游玩时会自动按蓝灯/绿灯关键词触发，无法查看或修改正文。你仍可切换到上方「全局世界书」管理自己的通用词条。
                </p>
              </div>
            ) : visibleLorebooks.length === 0 ? (
              <div className="text-xs text-center py-8" style={{ color: "var(--muted)" }}>
                暂无条目，点击右上角新增
              </div>
            ) : (
              visibleLorebooks.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-xl border space-y-2.5"
                  style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          onSaveLorebook({
                            ...entry,
                            mode: entry.mode === "constant" ? "keyword" : "constant",
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-3 h-3 rounded-full shrink-0 cursor-pointer"
                        style={{
                          background: entry.mode === "constant" ? "#3b82f6" : "#10b981",
                        }}
                        title={
                          entry.mode === "constant"
                            ? "蓝灯：常驻激活（点此切换为绿灯关键词触发）"
                            : "绿灯：关键词/正则触发（点此切换为蓝灯常驻）"
                        }
                      />
                      <input
                        value={entry.title}
                        onChange={(e) =>
                          onSaveLorebook({ ...entry, title: e.target.value, updatedAt: Date.now() })
                        }
                        className="bg-transparent text-xs font-semibold outline-none flex-1 min-w-0"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="checkbox"
                        checked={entry.enabled}
                        onChange={(e) =>
                          onSaveLorebook({
                            ...entry,
                            enabled: e.target.checked,
                            updatedAt: Date.now(),
                          })
                        }
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => onDeleteLorebook(entry.id)}
                        className="p-1 cursor-pointer"
                        style={{ color: "var(--danger)" }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {entry.mode === "keyword" && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10.5px]" style={{ color: "var(--muted)" }}>
                        <span>触发词（逗号分隔）</span>
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={entry.useRegex}
                            onChange={(e) =>
                              onSaveLorebook({
                                ...entry,
                                useRegex: e.target.checked,
                                updatedAt: Date.now(),
                              })
                            }
                          />
                          正则
                        </label>
                      </div>
                      <input
                        value={entry.keys.join(", ")}
                        onChange={(e) =>
                          onSaveLorebook({
                            ...entry,
                            keys: e.target.value
                              .split(/[,，]/)
                              .map((s) => s.trim())
                              .filter(Boolean),
                            updatedAt: Date.now(),
                          })
                        }
                        className="atelier-input w-full px-2.5 py-1 text-xs"
                      />
                    </div>
                  )}

                  <textarea
                    rows={3}
                    value={entry.content}
                    onChange={(e) =>
                      onSaveLorebook({ ...entry, content: e.target.value, updatedAt: Date.now() })
                    }
                    placeholder="世界书设定正文…"
                    className="atelier-input w-full p-2 text-xs leading-relaxed"
                  />

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <label className="space-y-0.5">
                      <span style={{ color: "var(--muted)" }}>插入位置</span>
                      <select
                        value={entry.position}
                        onChange={(e) =>
                          onSaveLorebook({
                            ...entry,
                            position: e.target.value as LorebookEntry["position"],
                            updatedAt: Date.now(),
                          })
                        }
                        className="atelier-input w-full px-2 py-1 text-[11px]"
                      >
                        <option value="before_char">角色设定前</option>
                        <option value="after_char">角色设定后</option>
                        <option value="at_depth">历史深度 @D</option>
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span style={{ color: "var(--muted)" }}>优先级 (Order)</span>
                      <input
                        type="number"
                        value={entry.order}
                        onChange={(e) =>
                          onSaveLorebook({
                            ...entry,
                            order: Number(e.target.value) || 0,
                            updatedAt: Date.now(),
                          })
                        }
                        className="atelier-input w-full px-2 py-1 text-[11px]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span style={{ color: "var(--muted)" }}>扫描深度 (Scan)</span>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={entry.scanDepth}
                        onChange={(e) =>
                          onSaveLorebook({
                            ...entry,
                            scanDepth: Math.max(1, Number(e.target.value) || 1),
                            updatedAt: Date.now(),
                          })
                        }
                        className="atelier-input w-full px-2 py-1 text-[11px]"
                      />
                    </label>
                    {entry.position === "at_depth" ? (
                      <label className="space-y-0.5">
                        <span style={{ color: "var(--muted)" }}>注入深度 @D</span>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={entry.depth}
                          onChange={(e) =>
                            onSaveLorebook({
                              ...entry,
                              depth: Math.max(0, Number(e.target.value) || 0),
                              updatedAt: Date.now(),
                            })
                          }
                          className="atelier-input w-full px-2 py-1 text-[11px]"
                        />
                      </label>
                    ) : (
                      <div className="grid grid-cols-2 gap-1">
                        <label className="space-y-0.5">
                          <span style={{ color: "var(--muted)" }}>粘性</span>
                          <input
                            type="number"
                            min={0}
                            value={entry.sticky}
                            onChange={(e) =>
                              onSaveLorebook({
                                ...entry,
                                sticky: Math.max(0, Number(e.target.value) || 0),
                                updatedAt: Date.now(),
                              })
                            }
                            className="atelier-input w-full px-1.5 py-1 text-[11px]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span style={{ color: "var(--muted)" }}>冷却</span>
                          <input
                            type="number"
                            min={0}
                            value={entry.cooldown}
                            onChange={(e) =>
                              onSaveLorebook({
                                ...entry,
                                cooldown: Math.max(0, Number(e.target.value) || 0),
                                updatedAt: Date.now(),
                              })
                            }
                            className="atelier-input w-full px-1.5 py-1 text-[11px]"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* 3. REGEX TAB */}
        {tab === "regex" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div
                className="inline-flex p-0.5 rounded-lg text-[11px]"
                style={{ background: "var(--surface-2)" }}
              >
                <button
                  type="button"
                  onClick={() => setRegexScope("card")}
                  className="px-2.5 py-1 rounded-md font-medium cursor-pointer"
                  style={{
                    background: regexScope === "card" ? "var(--surface)" : "transparent",
                    color: regexScope === "card" ? "var(--text)" : "var(--muted)",
                  }}
                >
                  卡片局部正则
                </button>
                <button
                  type="button"
                  onClick={() => setRegexScope("global")}
                  className="px-2.5 py-1 rounded-md font-medium cursor-pointer"
                  style={{
                    background: regexScope === "global" ? "var(--surface)" : "transparent",
                    color: regexScope === "global" ? "var(--text)" : "var(--muted)",
                  }}
                >
                  全局正则
                </button>
              </div>
              {!(regexScope === "card" && cardSealed) && (
                <button
                  type="button"
                  onClick={() =>
                    onSaveRegex({
                      id: makeId("rx"),
                      cardId: regexScope === "global" ? null : card?.id || null,
                      name: "新正则脚本",
                      pattern: "",
                      flags: "g",
                      replacement: "",
                      scope: "display",
                      extractAsStatePanel: false,
                      enabled: true,
                      order: visibleRegex.length * 10,
                    })
                  }
                  className="atelier-btn atelier-btn-primary px-2.5 py-1 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> 新增正则
                </button>
              )}
            </div>

            {regexScope === "card" && cardSealed ? (
              <div
                data-inspector-sealed-regex="true"
                className="p-3.5 rounded-xl border text-xs space-y-2 leading-relaxed"
                style={{ background: "var(--surface-2)", borderColor: "var(--accent-border)" }}
              >
                <div className="font-semibold flex items-center gap-1.5" style={{ color: "var(--accent)" }}>
                  <Lock className="w-3.5 h-3.5" />
                  <span>卡片局部正则已加密保护（共 {card?.protection?.sealedRegexCount || 0} 条）</span>
                </div>
                <p className="text-[11px]" style={{ color: "var(--text-2)" }}>
                  本卡附带的显示与渲染正则会在游玩时于内存自动生效，无法查看或修改源码。你仍可切换到上方「全局正则」管理自己的通用脚本。
                </p>
              </div>
            ) : visibleRegex.length === 0 ? (
              <div className="text-xs text-center py-8" style={{ color: "var(--muted)" }}>
                暂无正则脚本（导入 .charx 时 Risu customScripts 会自动映射至此）
              </div>
            ) : (
              visibleRegex.map((script) => (
                <div
                  key={script.id}
                  className="p-3 rounded-xl border space-y-2"
                  style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={script.name}
                      onChange={(e) => onSaveRegex({ ...script, name: e.target.value })}
                      className="bg-transparent text-xs font-semibold outline-none flex-1 min-w-0"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={script.enabled}
                        onChange={(e) => onSaveRegex({ ...script, enabled: e.target.checked })}
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => onDeleteRegex(script.id)}
                        className="cursor-pointer"
                        style={{ color: "var(--danger)" }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <input
                      value={script.pattern}
                      onChange={(e) => onSaveRegex({ ...script, pattern: e.target.value })}
                      placeholder="匹配正则"
                      className="atelier-input col-span-3 px-2 py-1 text-xs font-mono"
                    />
                    <input
                      value={script.flags}
                      onChange={(e) => onSaveRegex({ ...script, flags: e.target.value })}
                      placeholder="flags"
                      className="atelier-input px-2 py-1 text-xs font-mono"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={script.replacement}
                    onChange={(e) => onSaveRegex({ ...script, replacement: e.target.value })}
                    placeholder="替换为…"
                    className="atelier-input w-full p-2 text-xs font-mono"
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <select
                      value={script.scope}
                      onChange={(e) =>
                        onSaveRegex({
                          ...script,
                          scope: e.target.value as RegexScript["scope"],
                        })
                      }
                      className="atelier-input px-2 py-1 text-[11px]"
                    >
                      <option value="display">仅前端展示</option>
                      <option value="prompt">仅发往模型 Prompt</option>
                      <option value="both">双向生效</option>
                    </select>
                    <label
                      className="inline-flex items-center gap-1 cursor-pointer"
                      style={{ color: "var(--text-2)" }}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(script.extractAsStatePanel)}
                        onChange={(e) =>
                          onSaveRegex({
                            ...script,
                            extractAsStatePanel: e.target.checked,
                          })
                        }
                      />
                      渲染至 Shadow 状态栏
                    </label>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* 4. PROMPT COMPOSER TAB */}
        {tab === "prompt" && promptPreset && (
          <div className="space-y-3">
            {/* Hard Boundary Guard Switch */}
            <div
              className="p-3 rounded-xl border flex items-start justify-between gap-2"
              style={{
                background: promptPreset.enforcePersonaAndStateBoundary
                  ? "rgba(16,185,129,0.08)"
                  : "var(--surface-2)",
                borderColor: promptPreset.enforcePersonaAndStateBoundary
                  ? "rgba(16,185,129,0.3)"
                  : "var(--border)",
              }}
            >
              <div>
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5" style={{ color: "var(--success)" }} />
                  <span>隐藏设定与人称边界隔离</span>
                </div>
                <p className="text-[11px] mt-1 leading-relaxed" style={{ color: "var(--text-2)" }}>
                  硬约束模型：严禁在正文泄漏隐藏状态区块内容，严禁将玩家身份卡（Persona）设定套用到随机 NPC 身上。
                </p>
              </div>
              <input
                type="checkbox"
                checked={promptPreset.enforcePersonaAndStateBoundary}
                onChange={(e) =>
                  onUpdatePromptPreset({
                    ...promptPreset,
                    enforcePersonaAndStateBoundary: e.target.checked,
                    updatedAt: Date.now(),
                  })
                }
                className="mt-1 w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
              />
            </div>

            <div className="text-[11px]" style={{ color: "var(--muted)" }}>
              支持拖拽或点击箭头调整发往模型的提示词顺序：
            </div>

            <div className="space-y-2">
              {promptPreset.blocks.map((block, idx) => (
                <div
                  key={block.id}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex !== null) movePromptBlock(dragIndex, idx);
                    setDragIndex(null);
                  }}
                  className="p-2.5 rounded-xl border space-y-2"
                  style={{
                    background: "var(--surface-2)",
                    borderColor: dragIndex === idx ? "var(--accent)" : "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <GripVertical className="w-3.5 h-3.5 cursor-grab shrink-0" style={{ color: "var(--muted)" }} />
                      <input
                        type="checkbox"
                        checked={block.enabled}
                        onChange={(e) =>
                          updatePromptBlock(block.id, { enabled: e.target.checked })
                        }
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                      <span className="text-xs font-medium truncate">{block.label}</span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => movePromptBlock(idx, idx - 1)}
                        className="p-1 rounded hover:bg-black/5 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === promptPreset.blocks.length - 1}
                        onClick={() => movePromptBlock(idx, idx + 1)}
                        className="p-1 rounded hover:bg-black/5 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {(block.kind === "system" ||
                    block.kind === "style_preset" ||
                    block.kind === "authors_note") && (
                    <div className="space-y-1.5">
                      {block.kind === "authors_note" && (
                        <div className="flex items-center gap-2 text-[11px]">
                          <span style={{ color: "var(--muted)" }}>深度 @D</span>
                          <input
                            type="number"
                            min={0}
                            max={15}
                            value={block.depth ?? 1}
                            onChange={(e) =>
                              updatePromptBlock(block.id, {
                                depth: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="atelier-input w-16 px-2 py-0.5 text-xs"
                          />
                        </div>
                      )}
                      <textarea
                        rows={3}
                        value={block.content || ""}
                        onChange={(e) =>
                          updatePromptBlock(block.id, { content: e.target.value })
                        }
                        className="atelier-input w-full p-2 text-xs leading-relaxed"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. PERSONA TAB */}
        {tab === "persona" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium" style={{ color: "var(--text-2)" }}>
                玩家身份卡（Persona）
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-inspector-persona-ai-btn="true"
                  onClick={() => setPersonaAiOpen((v) => !v)}
                  className="atelier-btn px-2.5 py-1 text-xs"
                  style={{
                    background: personaAiOpen ? "var(--accent)" : "var(--accent-soft)",
                    borderColor: "var(--accent-border)",
                    color: personaAiOpen ? "#ffffff" : "var(--accent)",
                  }}
                >
                  <Wand2 className="w-3.5 h-3.5" /> AI 辅助生成
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next: Persona = {
                      id: makeId("persona"),
                      name: "新身份卡",
                      species: "",
                      description: "在此描述你的角色身份、外貌与随身物品。",
                      updatedAt: Date.now(),
                    };
                    onSavePersona(next);
                    onSelectPersona(next.id);
                  }}
                  className="atelier-btn atelier-btn-primary px-2.5 py-1 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> 新建身份
                </button>
              </div>
            </div>

            {personaAiOpen && (
              <PersonaAiHelper
                activeApiPreset={activeApiPreset}
                activePersona={personas.find((p) => p.id === activePersonaId) || personas[0] || null}
                currentCard={card}
                contentRating={contentRating}
                onChangeContentRating={onChangeContentRating}
                onSavePersona={onSavePersona}
                onSelectPersona={onSelectPersona}
                onClose={() => setPersonaAiOpen(false)}
                onNotify={onNotify}
              />
            )}

            {personas.map((p) => {
              const active = p.id === activePersonaId;
              return (
                <div
                  key={p.id}
                  className="p-3 rounded-xl border space-y-2"
                  style={{
                    background: active ? "var(--accent-soft)" : "var(--surface-2)",
                    borderColor: active ? "var(--accent-border)" : "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={p.name}
                      onChange={(e) =>
                        onSavePersona({ ...p, name: e.target.value, updatedAt: Date.now() })
                      }
                      className="bg-transparent text-xs font-semibold outline-none flex-1 min-w-0"
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!active && (
                        <button
                          type="button"
                          onClick={() => onSelectPersona(p.id)}
                          className="text-[11px] px-2 py-0.5 rounded-md cursor-pointer"
                          style={{ background: "var(--surface)", color: "var(--accent)" }}
                        >
                          设为当前
                        </button>
                      )}
                      {active && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                          style={{ background: "var(--accent)", color: "#fff" }}
                        >
                          使用中
                        </span>
                      )}
                      {personas.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeletePersona(p.id)}
                          className="cursor-pointer"
                          style={{ color: "var(--danger)" }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    value={p.species || ""}
                    onChange={(e) =>
                      onSavePersona({ ...p, species: e.target.value, updatedAt: Date.now() })
                    }
                    placeholder="兽人种族 / 外观简述（可选，如 银灰狼兽人）"
                    className="atelier-input w-full px-2 py-1 text-[11px]"
                  />
                  <textarea
                    rows={4}
                    value={p.description}
                    onChange={(e) =>
                      onSavePersona({ ...p, description: e.target.value, updatedAt: Date.now() })
                    }
                    placeholder="填写你的自设外貌、性格、口癖与背景，或点上方「AI 辅助生成」自动创建…"
                    className="atelier-input w-full p-2 text-xs leading-relaxed"
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* 6. CONTEXT DEBUG PREVIEW TAB */}
        {tab === "debug" &&
          (contextPreview ? (
            <div className="space-y-3.5">
              {cardSealed && (
                <div
                  data-inspector-sealed-preview-banner="true"
                  className="p-2.5 rounded-xl border text-[11px] flex items-center gap-2"
                  style={{
                    background: "var(--accent-soft)",
                    borderColor: "var(--accent-border)",
                    color: "var(--accent)",
                  }}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    已启用 <strong>Lv.1 脱敏预览</strong>：作者加密设定与世界书正文均已隐藏，仅保留真实 Token 估算与你的聊天历史。
                  </span>
                </div>
              )}
              <div
                className="p-3 rounded-xl border flex items-center justify-between text-xs"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <div>
                  <div className="font-semibold">本轮上下文估算</div>
                  <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                    共 {contextPreview.messages.length} 段消息 · 命中{" "}
                    {contextPreview.triggeredLorebook.length} 条世界书
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold tabular-nums" style={{ color: "var(--accent)" }}>
                    ~{contextPreview.estimatedTokens}
                  </div>
                  <div className="text-[10px]" style={{ color: "var(--muted)" }}>
                    Tokens
                  </div>
                </div>
              </div>

              {/* Triggered Lorebook Hits */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold" style={{ color: "var(--text-2)" }}>
                  本轮命中的世界书条目 ({contextPreview.triggeredLorebook.length})
                </div>
                {contextPreview.triggeredLorebook.length === 0 ? (
                  <div className="text-[11px] py-2" style={{ color: "var(--muted)" }}>
                    本轮未命中任何世界书条目
                  </div>
                ) : (
                  contextPreview.triggeredLorebook.map((hit, i) => (
                    <div
                      key={`${hit.entry.id}_${i}`}
                      className="px-2.5 py-2 rounded-lg border text-[11px] flex items-center justify-between gap-2"
                      style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{hit.entry.title}</div>
                        <div className="text-[10px]" style={{ color: "var(--muted)" }}>
                          位置：{hit.entry.position}
                          {hit.entry.position === "at_depth" ? ` @D${hit.entry.depth}` : ""} · Order{" "}
                          {hit.entry.order}
                          {hit.matchedKey ? ` · 命中「${hit.matchedKey}」` : ""}
                        </div>
                      </div>
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                        style={{
                          background:
                            hit.reason === "constant"
                              ? "rgba(59,130,246,0.14)"
                              : hit.reason === "sticky"
                              ? "rgba(217,119,6,0.14)"
                              : "rgba(16,185,129,0.14)",
                          color:
                            hit.reason === "constant"
                              ? "#3b82f6"
                              : hit.reason === "sticky"
                              ? "var(--warn)"
                              : "var(--success)",
                        }}
                      >
                        {hit.reason === "constant"
                          ? "蓝灯常驻"
                          : hit.reason === "sticky"
                          ? "粘性维持"
                          : "绿灯触发"}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {/* Final Prompt Sequence */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold" style={{ color: "var(--text-2)" }}>
                    最终拼装 Prompt 序列
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowRawPayload((v) => !v)}
                    className="text-[11px] cursor-pointer hover:underline"
                    style={{ color: "var(--accent)" }}
                  >
                    {showRawPayload ? "查看分段视图" : "查看原始 API JSON"}
                  </button>
                </div>

                {showRawPayload ? (
                  <pre
                    className="p-2.5 rounded-xl border text-[10.5px] font-mono overflow-x-auto max-h-96 whitespace-pre-wrap break-all"
                    style={{
                      background: "var(--surface-2)",
                      borderColor: "var(--border)",
                      color: "var(--text-2)",
                    }}
                  >
                    {JSON.stringify(contextPreview.providerPayloadPreview, null, 2)}
                  </pre>
                ) : (
                  <div className="space-y-2">
                    {contextPreview.messages.map((m, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl border space-y-1"
                        style={{
                          background: "var(--surface-2)",
                          borderColor: m.cacheBreakpoint
                            ? "var(--accent-border)"
                            : "var(--border)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-1 text-[10.5px]">
                          <span className="font-semibold uppercase" style={{ color: "var(--accent)" }}>
                            {m.role} · {m.sourceLabel || `#${idx + 1}`}
                          </span>
                          {m.cacheBreakpoint && (
                            <span
                              className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold"
                              style={{ background: "var(--accent)", color: "#fff" }}
                            >
                              {m.cacheBreakpoint === "static"
                                ? "CACHE STATIC"
                                : "CACHE HISTORY"}
                            </span>
                          )}
                        </div>
                        <div
                          className="text-[11px] whitespace-pre-wrap break-words max-h-32 overflow-y-auto leading-relaxed"
                          style={{ color: "var(--text-2)" }}
                        >
                          {m.content}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-xs text-center py-8" style={{ color: "var(--muted)" }}>
              请先选择一个对话以预览实时上下文
            </div>
          ))}
      </div>
    </aside>
  );
};
