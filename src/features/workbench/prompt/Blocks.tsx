import { useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { makeId } from "../../../db/database";
import { estimateTokensRough } from "../../../engine/prompt-assembler";
import { openWorkbench } from "../../../state/navigation";
import type { PromptBlock, PromptBlockKind, PromptPreset } from "../../../types/models";
import type { WorkbenchTab } from "../../../state/store";
import {
  Button, confirm, confirmDelete, cx, Field, NumberInput, Note, Section, Select, Sheet, Sortable, TextInput, useFieldId, useUiLanguage,
} from "../../../ui";
import { count } from "../parts/model";
import { RowSwitch } from "../parts/RowSwitch";
import { changePreset } from "../parts/save";
import { Writing } from "../parts/TextSheet";
import { blockName, hasOwnText, kindAbout } from "./words";

const FILLED_BY: Partial<Record<PromptBlockKind, WorkbenchTab>> = {
  character: "card", persona: "persona", lorebook_before: "lorebook", lorebook_after: "lorebook",
};

/** The parts of the preset in the order they are sent. */
export function Blocks({ preset }: { preset: PromptPreset }) {
  const { t } = useUiLanguage();
  const [edited, setEdited] = useState<{ n: number; open: boolean; block: PromptBlock } | null>(null);
  const change = (id: string, patch: Partial<PromptBlock>) =>
    changePreset(preset.id, (now) => ({ blocks: now.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));
  const edit = (block: PromptBlock) => setEdited((now) => ({ n: (now?.n ?? 0) + 1, open: true, block }));
  const close = () => setEdited((now) => now && { ...now, open: false });
  const insert = (block: PromptBlock, after?: string) =>
    changePreset(preset.id, ({ blocks }) => {
      const at = after ? blocks.findIndex((b) => b.id === after) + 1 : 0;
      return { blocks: [...blocks.slice(0, at), block, ...blocks.slice(at)] };
    });
  const add = async () => {
    const block: PromptBlock = { id: makeId("pb"), kind: "system", label: t("新的一段", "New part"), enabled: true, content: "", role: "system" };
    await insert(block);
    edit(block);
  };
  const missing = (["history", "character"] as const).filter((kind) => !preset.blocks.some((b) => b.kind === kind && b.enabled));

  return (
    <Section
      title={t("发送顺序", "Order of sending")}
      about={t("从上到下发给模型。拖动左边可以换位置。", "Sent from top to bottom. Drag by the handle to move.")}
      action={<Button size="small" icon={<Plus />} onClick={() => void add()}>{t("加一段", "Add")}</Button>}
    >
      {missing.map((kind) => (
        <Note key={kind} tone="warn">
          {kind === "history"
            ? t("聊天记录关着，模型看不到你说的话。", "The chat is off: the model can't see what you say.")
            : t("角色设定关着，模型不知道自己在演谁。", "The character is off: the model does not know who to play.")}
        </Note>
      ))}
      <Sortable
        className="list prompt-blocks"
        items={preset.blocks}
        onMove={(ids) => void changePreset(preset.id, ({ blocks }) => ({
          blocks: [...blocks].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)),
        }))}
        render={(block, handle) => {
          const own = hasOwnText(block.kind);
          const name = blockName(block);
          const text = block.content?.trim() ?? "";
          const tab = FILLED_BY[block.kind];
          const go = own ? () => edit(block) : tab && (() => openWorkbench(tab));
          const body = (
            <>
              <span className="row-line">
                <span className="row-title">{name}</span>
                {own && text && <span className="row-meta">{count(estimateTokensRough(text))}</span>}
              </span>
              <span className="row-sub">
                {!own ? kindAbout(block.kind) : text || (block.enabled ? t("空的，不发送", "Empty, not sent") : t("空的", "Empty"))}
              </span>
            </>
          );
          return (
            <div className={cx("row prompt-block", !block.enabled && "is-off")}>
              {handle}
              {go
                ? <button type="button" className="row-main" onClick={go}><span className="row-text">{body}</span></button>
                : <div className="row-main"><span className="row-text">{body}</span></div>}
              <RowSwitch checked={block.enabled} label={t(`发送「${name}」`, `Send ${name}`)} onChange={(enabled) => void change(block.id, { enabled })} />
            </div>
          );
        }}
      />
      {edited && (
        <BlockSheet
          key={edited.n}
          open={edited.open}
          block={edited.block}
          onClose={close}
          onSave={(patch) => change(edited.block.id, patch)}
          onCopy={(block) => insert({ ...block, id: makeId("pb"), label: t(`${blockName(block)} 副本`, `${blockName(block)} copy`) }, edited.block.id)}
          onDelete={() => changePreset(preset.id, ({ blocks }) => ({ blocks: blocks.filter((b) => b.id !== edited.block.id) }))}
        />
      )}
    </Section>
  );
}

function BlockSheet({ block, open, onClose, onSave, onCopy, onDelete }: {
  block: PromptBlock;
  open: boolean;
  onClose: () => void;
  onSave: (patch: Partial<PromptBlock>) => unknown;
  onCopy: (block: PromptBlock) => unknown;
  onDelete: () => unknown;
}) {
  const { t } = useUiLanguage();
  const nameId = useFieldId();
  const roleId = useFieldId();
  const depthId = useFieldId();
  const [label, setLabel] = useState(blockName(block));
  const [content, setContent] = useState(block.content ?? "");
  const [role, setRole] = useState(block.role ?? "system");
  const [depth, setDepth] = useState(block.depth ?? 1);
  const isNote = block.kind === "authors_note";
  const patch: Partial<PromptBlock> = {
    ...(label !== blockName(block) ? { label } : {}),
    // Whoever writes a part that was empty wants it sent.
    ...(content !== (block.content ?? "") ? { content, ...(block.content?.trim() ? {} : { enabled: true }) } : {}),
    ...(role !== (block.role ?? "system") ? { role } : {}),
    ...(isNote && depth !== (block.depth ?? 1) ? { depth } : {}),
  };
  const changed = Object.keys(patch).length > 0;
  const leave = async () => {
    const leaving = !changed || (await confirm({
      title: t("改动还没有保存", "Your changes are not saved"),
      confirm: t("不保存", "Discard"), cancel: t("继续写", "Keep writing"), danger: true,
    }));
    if (leaving) onClose();
  };
  const remove = async () => {
    if (!(await confirmDelete(t(`删除「${label}」？`, `Delete “${label}”?`)))) return;
    void onDelete();
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={() => void leave()}
      title={blockName(block)}
      size="large"
      className="bench-text-sheet"
      footer={
        <>
          <Button onClick={() => void leave()}>{t("取消", "Cancel")}</Button>
          <Button kind="primary" disabled={!changed} onClick={() => { void onSave(patch); onClose(); }}>{t("保存", "Save")}</Button>
        </>
      }
    >
      <div className="bench-form">
        <Field label={t("名字", "Name")} htmlFor={nameId}><TextInput id={nameId} value={label} onChange={setLabel} /></Field>
        <div className="bench-pair">
          <Field label={t("以谁的口吻", "Spoken by")} htmlFor={roleId}>
            <Select id={roleId} value={role} onChange={setRole} options={[
              { value: "system", label: t("系统", "System") },
              { value: "user", label: t("玩家", "Player") },
              { value: "assistant", label: t("角色", "Character") },
            ]} />
          </Field>
          {isNote && (
            <Field label={t("倒数第几条之前", "Messages after it")} htmlFor={depthId}>
              <NumberInput id={depthId} value={depth} min={0} max={15} step={1} onChange={(n) => n !== null && setDepth(Math.round(n))} />
            </Field>
          )}
        </div>
        <Writing about={`提示词预设 · ${label}`} label={t("内容", "Content")} text={content} onChange={setContent}
          placeholder={t("空着就不发送。可以用 {{char}} 和 {{user}}。", "Not sent while empty. {{char}} and {{user}} are filled in.")} />
        <div className="bench-row-actions">
          <Button size="small" icon={<Copy />} onClick={() => { void onCopy({ ...block, ...patch }); onClose(); }}>{t("复制一段", "Duplicate")}</Button>
          <Button size="small" kind="plain" className="bench-delete" icon={<Trash2 />} onClick={() => void remove()}>{t("删除这一段", "Delete this part")}</Button>
        </div>
      </div>
    </Sheet>
  );
}
