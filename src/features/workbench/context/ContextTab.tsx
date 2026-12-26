import { useEffect, useMemo, useState } from "react";
import { Braces, ChevronRight, Copy, Lock, Pencil } from "lucide-react";
import { useFeature } from "../../../modes/features";
import { isSealedCard } from "../../../engine/card-crypto";
import { useContextPreview } from "../../../state/runtime";
import { selectApiPreset, selectCard, selectPromptPreset, selectSession, selectSessionHasSealed } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import { Button, cx, Empty, List, Row, Section, useUiLanguage } from "../../../ui";
import { copyText } from "../parts/copy";
import { useJsonSheet } from "../parts/JsonSheet";
import { count } from "../parts/model";
import { useTextSheet, type TextSheetSpec } from "../parts/TextSheet";
import { editTarget } from "./editing";
import { sentParts, type SentMessage, type SentPart } from "./parts";

export function ContextTab() {
  const { t } = useUiLanguage();
  const preview = useContextPreview();
  const preset = useStore(selectPromptPreset);
  const connection = useStore(selectApiPreset);
  const [open, setOpen] = useState<string | null>(null);
  const [late, setLate] = useState(false);
  const { edit, sheet } = useTextSheet();
  const parts = useMemo(() => (preview ? sentParts(preview, preset) : []), [preview, preset]);
  useEffect(() => {
    setLate(false);
    if (preview) return;
    const timer = setTimeout(() => setLate(true), 3000);
    return () => clearTimeout(timer);
  }, [preview]);

  if (!preview) {
    if (!connection) return <Empty title={t("还没有连接模型", "No model is connected")} text={t("在「设置 · 接口」里加一个连接，这里才算得出来。", "Add a connection under Settings, Connection to see this.")} />;
    return late
      ? <Empty title={t("算不出要发送的内容", "What would be sent can't be worked out")} text={t("可能是保护卡在这台设备上打不开。", "Perhaps a protected card can't be opened on this device.")} />
      : <p className="bench-busy" role="status"><span className="spinner" aria-hidden />{t("正在算…", "Working it out…")}</p>;
  }
  const largest = Math.max(1, ...parts.map((part) => part.tokens));
  return (
    <>
      <div className="ctx-sum">
        <p className="ctx-total"><strong>{count(preview.estimatedTokens)}</strong> tokens</p>
        <p className="field-help">{t("下一条消息会发送这些，不含你正要写的话。数字是估算。", "Goes with the next message, without what you are about to write. An estimate.")}</p>
      </div>
      <ol className="ctx-parts">
        {parts.map((part) => (
          <Part key={part.key} part={part} share={part.tokens / largest} isOpen={open === part.key}
            onToggle={() => setOpen(open === part.key ? null : part.key)} edit={edit} />
        ))}
      </ol>
      <RawData payload={preview.providerPayloadPreview} />
      {sheet}
    </>
  );
}

function Part({ part, share, isOpen, onToggle, edit }: {
  part: SentPart; share: number; isOpen: boolean; onToggle: () => void; edit: (spec: TextSheetSpec) => void;
}) {
  const { t } = useUiLanguage();
  const cut = part.messages.at(-1)?.cacheBreakpoint;
  return (
    <li className={cx("ctx-part", isOpen && "is-open")}>
      <button type="button" className="ctx-head" aria-expanded={isOpen} onClick={onToggle}>
        <span className="row-line">
          <span className="row-title">{part.name}</span>
          {part.locked && <Lock className="ctx-lock" aria-label={t("作者保护", "Protected")} />}
          <span className="row-meta">{part.messages.length > 1 && t(`${part.messages.length} 条 · `, `${part.messages.length} · `)}{count(part.tokens)}</span>
        </span>
        <span className="ctx-bar" aria-hidden><span style={{ width: `${Math.max(1, share * 100)}%` }} /></span>
      </button>
      {isOpen && (part.locked
        ? <p className="field-help ctx-body">{t("作者保护了这部分，只能看到大小。", "Its author protected this part. Only its size is shown.")}</p>
        : <div className="ctx-body">{part.messages.map((message, i) => <Sent key={i} message={message} name={part.name} edit={edit} many={part.messages.length > 1} />)}</div>)}
      {cut && <p className="ctx-cut">{t("以上可以走缓存，更便宜", "Up to here from the cache, cheaper")}</p>}
    </li>
  );
}

function Sent({ message, name, many, edit }: { message: SentMessage; name: string; many: boolean; edit: (spec: TextSheetSpec) => void }) {
  const { t } = useUiLanguage();
  const [all, setAll] = useState(false);
  const limit = many ? 160 : 600;
  const isLong = message.content.length > limit * 1.2;
  const change = editTarget(message.editTarget, name, edit);
  const who = { system: t("系统", "System"), user: t("玩家", "Player"), assistant: t("角色", "Character"), tool: t("工具", "Tool") }[message.role];
  return (
    <div className="ctx-sent">
      <p className="field-help">{who}</p>
      <p className="ctx-text">{isLong && !all ? `${message.content.slice(0, limit).trimEnd()}…` : message.content}</p>
      <div className="ctx-actions">
        {isLong && <Button size="small" kind="plain" onClick={() => setAll(!all)}>{all ? t("收起", "Show less") : t("看全文", "Read all")}</Button>}
        {change && <Button size="small" kind="plain" icon={<Pencil />} onClick={change}>{t("编辑", "Edit")}</Button>}
        <Button size="small" kind="plain" icon={<Copy />} onClick={() => void copyText(message.content)}>{t("复制", "Copy")}</Button>
      </div>
    </div>
  );
}

function RawData({ payload }: { payload: Record<string, unknown> }) {
  const { t } = useUiLanguage();
  const session = useStore(selectSession);
  const card = useStore(selectCard);
  const hasSealed = useStore(selectSessionHasSealed);
  const { show, sheet } = useJsonSheet();
  if (!useFeature("bench.rawJson") || !session) return null;
  const go = <ChevronRight className="bench-go" aria-hidden />;
  const one = (title: string, text: string, file: string, value: () => unknown) => (
    <Row lead={<Braces />} title={title} text={text} end={go} onClick={() => show({ title, file, value: value() })} />
  );
  return (
    <Section title={t("原始数据", "Raw data")}>
      <List>
        {one(t("请求", "Request"), hasSealed ? t("保护卡的内容已涂黑", "Texts of protected cards are blacked out") : t("发给接口的 JSON", "The JSON for the provider"), "request", () => payload)}
        {card && !isSealedCard(card) && one(t("角色卡", "Card"), card.name, card.name, () => card)}
        {one(t("对话", "Chat"), session.title, session.title, () => ({
          ...session, checkpoints: session.checkpoints?.map(({ messagesSnapshot, ...c }) => ({ ...c, messages: messagesSnapshot.length })),
        }))}
      </List>
      {sheet}
    </Section>
  );
}
