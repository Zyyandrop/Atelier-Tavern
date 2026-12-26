import { estimateTokensRough } from "../../../engine/prompt-assembler";
import { useFeature } from "../../../modes/features";
import type { LorebookEntry } from "../../../types/models";
import {
  Button,
  Checkbox,
  Disclosure,
  Field,
  NumberInput,
  Segmented,
  Select,
  Switch,
  useFieldId,
  useUiLanguage,
} from "../../../ui";
import { count } from "../parts/model";
import { Page } from "../parts/Page";
import { SavedField } from "../parts/SavedField";
import { patchEntry } from "../parts/save";
import { useTextSheet } from "../parts/TextSheet";
import { Keys } from "./Keys";

export function EntryPage({ entry, isFresh, state, onBack, onDelete }: {
  entry: LorebookEntry;
  /** Not in the database yet: the first change puts it there */
  isFresh: boolean;
  /** Whether it is sent, and why */
  state: string;
  onBack: () => void;
  onDelete: () => void;
}) {
  const { t } = useUiLanguage();
  const openAll = useFeature("bench.promptOrder");
  const { edit, sheet } = useTextSheet();
  const save = (patch: Partial<LorebookEntry>) => patchEntry(entry.id, patch, isFresh ? entry : undefined);
  const isKeyword = entry.mode === "keyword";
  const content = t("内容", "Content");

  return (
    <Page title={entry.title || t("新条目", "New entry")} onBack={onBack} backLabel={t("回到世界书", "Back to the lorebook")}>
      <div className="bench-form">
        <Switch checked={entry.enabled} onChange={(enabled) => void save({ enabled })} label={t("启用", "In use")} help={state} />
        <SavedField label={t("名字", "Name")} value={entry.title} save={(title) => save({ title })}
          help={t("只给你自己看，不发送。", "For you only, not sent.")} />
        <Field label={t("什么时候带上", "When it is sent")}>
          <Segmented
            label={t("什么时候带上", "When it is sent")}
            value={entry.mode}
            onChange={(mode) => void save({ mode })}
            options={[
              { value: "keyword", label: t("聊到时", "On mention") },
              { value: "constant", label: t("一直", "Always") },
            ]}
          />
        </Field>
        {isKeyword && <Keys keys={entry.keys} isPattern={entry.useRegex} onChange={(keys) => void save({ keys })} />}
        <SavedField
          label={content}
          rows={6}
          maxRows={16}
          value={entry.content}
          placeholder={t("这个东西、这个地方、这个人是什么样的", "What this thing, place or person is like")}
          help={t(`约 ${count(estimateTokensRough(entry.content))} tokens`, `About ${count(estimateTokensRough(entry.content))} tokens`)}
          save={(text) => save({ content: text })}
          onEnlarge={() => edit({
            title: entry.title || t("新条目", "New entry"),
            texts: [{ id: entry.id, label: content, about: `世界书条目「${entry.title}」`, text: entry.content, save: (text) => save({ content: text }) }],
          })}
        />
      </div>
      <Disclosure className="bench-settings" title={t("位置和触发", "Place and trigger")} defaultOpen={openAll}>
        <Place entry={entry} save={save} />
        {isKeyword && <Trigger entry={entry} save={save} />}
      </Disclosure>
      {!isFresh && (
        <Button size="small" kind="plain" className="bench-delete" onClick={onDelete}>{t("删除这一条", "Delete this entry")}</Button>
      )}
      {sheet}
    </Page>
  );
}

type Save = (patch: Partial<LorebookEntry>) => unknown;

function Num({ label, value, min, max, help, onChange }: {
  label: string;
  value: number;
  min: number;
  max?: number;
  help?: string;
  onChange: (value: number) => unknown;
}) {
  const id = useFieldId();
  return (
    <Field label={label} help={help} htmlFor={id}>
      <NumberInput id={id} value={value} min={min} max={max} step={1} onChange={(n) => n !== null && void onChange(Math.round(n))} />
    </Field>
  );
}

function Place({ entry, save }: { entry: LorebookEntry; save: Save }) {
  const { t } = useUiLanguage();
  const id = useFieldId();
  const roleId = useFieldId();
  return (
    <>
      <Field label={t("放在哪里", "Where it goes")} htmlFor={id}>
        <Select
          id={id}
          value={entry.position}
          onChange={(position) => void save({ position })}
          options={[
            { value: "before_char", label: t("角色设定前面", "Before the character") },
            { value: "after_char", label: t("角色设定后面", "After the character") },
            { value: "at_depth", label: t("插进聊天记录里", "Among the messages") },
          ]}
        />
      </Field>
      {entry.position === "at_depth" && (
        <div className="bench-pair">
          <Num label={t("倒数第几条之前", "Messages after it")} value={entry.depth} min={0} max={20} onChange={(depth) => save({ depth })} />
          <Field label={t("以谁的口吻", "Spoken by")} htmlFor={roleId}>
            <Select
              id={roleId}
              value={entry.role}
              onChange={(role) => void save({ role })}
              options={[
                { value: "system", label: t("系统", "System") },
                { value: "user", label: t("玩家", "Player") },
                { value: "assistant", label: t("角色", "Character") },
              ]}
            />
          </Field>
        </div>
      )}
      <Num label={t("顺序", "Order")} value={entry.order} min={-99999} help={t("数字大的排在前面。", "Higher numbers come first.")}
        onChange={(order) => save({ order })} />
    </>
  );
}

function Trigger({ entry, save }: { entry: LorebookEntry; save: Save }) {
  const { t } = useUiLanguage();
  return (
    <>
      <Num label={t("往回看几条消息", "Messages to look through")} value={entry.scanDepth} min={1} max={30} onChange={(scanDepth) => save({ scanDepth })} />
      <div className="bench-pair">
        <Num label={t("触发后留几轮", "Stays for")} value={entry.sticky} min={0} onChange={(sticky) => save({ sticky })} />
        <Num label={t("之后歇几轮", "Then rests for")} value={entry.cooldown} min={0} onChange={(cooldown) => save({ cooldown })} />
      </div>
      <div>
        <Checkbox checked={entry.useRegex} onChange={(useRegex) => void save({ useRegex })}>{t("触发词是正则表达式", "Keywords are patterns (regex)")}</Checkbox>
        <Checkbox checked={entry.caseSensitive} onChange={(caseSensitive) => void save({ caseSensitive })}>{t("区分大小写", "Match upper and lower case")}</Checkbox>
      </div>
    </>
  );
}
