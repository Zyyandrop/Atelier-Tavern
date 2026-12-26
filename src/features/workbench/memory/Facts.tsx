import { useState } from "react";
import { Pin, Plus } from "lucide-react";
import { makeId } from "../../../db/database";
import { getState } from "../../../state/store";
import type { MemoryAnchorCategory, MemoryDetailAnchor, SessionMemoryState } from "../../../types/models";
import {
  Button,
  Checkbox,
  confirmDelete,
  cx,
  Disclosure,
  Field,
  List,
  Row,
  Section,
  Select,
  TextArea,
  useFieldId,
  useUiLanguage,
} from "../../../ui";
import { SavedField } from "../parts/SavedField";
import { changeMemory } from "../parts/save";
import { KINDS, kindName } from "./words";

const pinnedFirst = (a: MemoryDetailAnchor, b: MemoryDetailAnchor) => Number(b.pinned) - Number(a.pinned);

const groups = (memory: SessionMemoryState) =>
  KINDS.map((kind) => ({
    kind,
    facts: memory.anchors.filter((a) => !a.resolved && a.category === kind.id).sort(pinnedFirst),
  })).filter((group) => group.facts.length);

/** To read: what is remembered. */
export function FactStory({ memory }: { memory: SessionMemoryState }) {
  const { t } = useUiLanguage();
  const shown = groups(memory);
  if (!shown.length) return null;
  return (
    <Section title={t("不会忘记的事", "What is remembered")}>
      {shown.map(({ kind, facts }) => (
        <div key={kind.id} className="mem-kind">
          <h4 className="mem-kind-name">{kind.name()}</h4>
          <ul className="mem-facts">
            {facts.map((fact) => <li key={fact.id}>{fact.fact}</li>)}
          </ul>
        </div>
      ))}
    </Section>
  );
}

/** To work on: every fact opens in its place. */
export function FactList({ sessionId, memory, adding, setAdding }: {
  sessionId: string;
  memory: SessionMemoryState;
  /** The form for a new one is open */
  adding: boolean;
  setAdding: (adding: boolean) => void;
}) {
  const { t } = useUiLanguage();
  const [open, setOpen] = useState<string | null>(null);
  const shown = groups(memory);
  const done = memory.anchors.filter((a) => a.resolved);

  const change = (id: string, patch: Partial<MemoryDetailAnchor>) =>
    changeMemory(sessionId, (now) => ({
      anchors: now.anchors.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  const remove = async (fact: MemoryDetailAnchor) => {
    if (await confirmDelete(t("删除这条细节？", "Delete this detail?"), fact.fact)) {
      void changeMemory(sessionId, (now) => ({ anchors: now.anchors.filter((a) => a.id !== fact.id) }));
    }
  };

  return (
    <Section
      title={t("细节", "Details")}
      about={t("每一条都随消息发送，固定的排在前面。", "Every one is sent along; pinned ones come first.")}
      action={!adding && (
        <Button size="small" icon={<Plus />} onClick={() => setAdding(true)}>{t("记一条", "Add")}</Button>
      )}
    >
      {adding && <NewFact sessionId={sessionId} onDone={() => setAdding(false)} />}
      {shown.map(({ kind, facts }) => (
        <div key={kind.id} className="mem-kind">
          <h4 className="mem-kind-name">{kind.name()}</h4>
          <ul className="list">
            {facts.map((fact) => {
              const isOpen = fact.id === open;
              return (
                <li key={fact.id} className={cx("mem-fact", isOpen && "is-open")}>
                  <button type="button" className="mem-fact-head" aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : fact.id)}>
                    <span className="mem-fact-text">{fact.fact || t("空的，不发送", "Empty, not sent")}</span>
                    {fact.pinned && <Pin className="mem-pin" aria-label={t("已固定", "Pinned")} />}
                  </button>
                  {isOpen && (
                    <div className="bench-form">
                      <SavedField
                        label={t("细节", "Detail")}
                        rows={2}
                        value={fact.fact}
                        save={(text) => change(fact.id, { fact: text })}
                        help={fact.sourceSeq === undefined
                          ? undefined
                          : t(`来自第 ${fact.sourceSeq + 1} 条消息`, `From message ${fact.sourceSeq + 1}`)}
                      />
                      <Field label={t("种类", "Kind")}>
                        <KindSelect value={fact.category} onChange={(category) => void change(fact.id, { category })} />
                      </Field>
                      <Checkbox checked={fact.pinned} onChange={(pinned) => void change(fact.id, { pinned })}>
                        {t("固定：告诉模型绝不能忘", "Pinned: the model must never forget it")}
                      </Checkbox>
                      <div className="bench-row-actions">
                        <Button size="small" onClick={() => void change(fact.id, { resolved: true })}>
                          {t("已了结", "Settled")}
                        </Button>
                        <Button size="small" kind="plain" className="bench-delete" onClick={() => void remove(fact)}>
                          {t("删除", "Delete")}
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {done.length > 0 && (
        <Disclosure title={t("已了结", "Settled")} meta={done.length}>
          <p className="field-help">{t("留着备查，不再发送。", "Kept for you, no longer sent.")}</p>
          <List>
            {done.map((fact) => (
              <Row
                key={fact.id}
                className="mem-done"
                title={fact.fact}
                text={kindName(fact.category)}
                end={
                  <Button size="small" kind="plain" onClick={() => void change(fact.id, { resolved: false })}>
                    {t("恢复", "Restore")}
                  </Button>
                }
              />
            ))}
          </List>
        </Disclosure>
      )}
    </Section>
  );
}

function KindSelect({ value, onChange }: {
  value: MemoryAnchorCategory;
  onChange: (kind: MemoryAnchorCategory) => void;
}) {
  const { t } = useUiLanguage();
  return (
    <Select
      label={t("种类", "Kind")}
      value={value}
      onChange={onChange}
      options={KINDS.map((kind) => ({ value: kind.id, label: kind.name() }))}
    />
  );
}

function NewFact({ sessionId, onDone }: { sessionId: string; onDone: () => void }) {
  const { t } = useUiLanguage();
  const id = useFieldId();
  const [text, setText] = useState("");
  const [kind, setKind] = useState<MemoryAnchorCategory>("item_clue");
  const add = () => {
    const fact = text.trim();
    if (!fact) return;
    void changeMemory(sessionId, (now) => ({
      anchors: [
        {
          id: makeId("anc"), category: kind, fact, pinned: true, createdAt: Date.now(),
          sourceSeq: getState().messages.at(-1)?.seq,
        },
        ...now.anchors,
      ],
    }));
    onDone();
  };
  return (
    <div className="bench-form bench-new">
      <Field label={t("要记住什么", "What to remember")} htmlFor={id}>
        <TextArea
          id={id}
          autoFocus
          rows={2}
          value={text}
          onChange={setText}
          placeholder={t(`比如：${KINDS.find((k) => k.id === kind)!.hint()}`, `Such as: ${KINDS.find((k) => k.id === kind)!.hint()}`)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            add();
          }}
        />
      </Field>
      <Field label={t("种类", "Kind")}><KindSelect value={kind} onChange={setKind} /></Field>
      <div className="bench-row-actions">
        <Button size="small" kind="primary" disabled={!text.trim()} onClick={add}>{t("记住", "Remember")}</Button>
        <Button size="small" kind="plain" onClick={onDone}>{t("取消", "Cancel")}</Button>
      </div>
    </div>
  );
}
