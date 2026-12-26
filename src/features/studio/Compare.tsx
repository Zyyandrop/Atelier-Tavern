import { useState } from "react";
import { Button, Checkbox, cx, Disclosure, Empty, Note, Segmented, useMedia, useUiLanguage } from "../../ui";
import { FoldTitle } from "./Opening";
import { sizeOf } from "./text";
import { fieldName, type Change, type Proposal } from "./usePolish";

/** Longer texts are shown in part until they are asked for. */
const TALL = 420;

const NONE: ReadonlySet<string> = new Set();

/** What the author takes over of a proposal: all of it, until something is refused. */
export function useTaking(proposal: Proposal | null) {
  const [choice, setChoice] = useState({ of: proposal, refused: NONE });
  const refused = choice.of === proposal ? choice.refused : NONE;
  const changes = proposal?.changes.filter((c) => !refused.has(c.field)) ?? [];
  const entries = proposal?.entries.filter((e) => !refused.has(e.id)) ?? [];
  return {
    refused, changes, entries,
    count: changes.length + entries.length,
    take(id: string, on: boolean) {
      const next = new Set(refused);
      if (on) next.delete(id);
      else next.add(id);
      setChoice({ of: proposal, refused: next });
    },
  };
}

/** Every changed text beside the one before. The author takes over what is better. */
export function Compare({ proposal, refused, take }: { proposal: Proposal } & Pick<ReturnType<typeof useTaking>, "refused" | "take">) {
  const { t } = useUiLanguage();
  const nothing = !proposal.changes.length && !proposal.entries.length;
  return (
    <>
      <div className="studio-stack">
        {proposal.failedModel && (
          <Note tone="warn">{t("模型两次都没有写出能用的结果，下面是现成的模板，不是它写的。换个模型通常就好。", "The model gave nothing usable, twice. What you see here is the ready-made template, not its work. Another model usually helps.")}</Note>
        )}
        {proposal.isTemplate && !proposal.failedModel && !nothing && (
          <p className="field-help">{t("这些是按你的角色填好名字的模板，用上以后再改细节。", "These are templates with the name of your character filled in. Take them over and change the details.")}</p>
        )}
        {proposal.note && <p className="studio-compare-note">{proposal.note}</p>}
        {proposal.cost && <p className="field-help">{proposal.cost}</p>}
      </div>
      {nothing && <Empty title={t("没有要改的地方", "Nothing to change")} text={t("结果和现在的一样。换个方向再试试。", "The result is the same as what you have. Try another direction.")} />}
      {proposal.changes.map((change) => (
        <ChangeRow key={change.field} change={change} taken={!refused.has(change.field)} onTake={(on) => take(change.field, on)} />
      ))}
      {proposal.entries.length > 0 && (
        <section className="studio-change">
          <h3 className="section-title">{t("新的世界书", "New lorebook entries")}</h3>
          <div className="studio-folds">
            {proposal.entries.map((entry) => (
              <div key={entry.id} className={cx("studio-new-entry", refused.has(entry.id) && "is-refused")}>
                <Checkbox checked={!refused.has(entry.id)} onChange={(on) => take(entry.id, on)}>
                  <span className="studio-only-read">{t(`用上「${entry.title}」`, `Use “${entry.title}”`)}</span>
                </Checkbox>
                <Disclosure className="studio-fold" title={<FoldTitle title={entry.title} text={entry.keys.join(t("、", ", "))} />} meta={sizeOf(entry.content)}>
                  <p className="studio-sheet-text">{entry.content}</p>
                </Disclosure>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function ChangeRow({ change, taken, onTake }: { change: Change; taken: boolean; onTake: (on: boolean) => void }) {
  const { t } = useUiLanguage();
  const roomy = useMedia("(min-width: 760px)");
  const [side, setSide] = useState<"before" | "after">("after");
  const [whole, setWhole] = useState(false);
  const { field, before, after } = change;
  const tall = Math.max(before.length, after.length) > TALL;
  const text = (which: "before" | "after") => {
    const content = which === "before" ? before : after;
    return (
      <div className={cx("studio-version", `is-${which}`, which === (taken ? "after" : "before") && "is-chosen")}>
        {roomy && <p className="studio-version-name">{which === "before" ? t("改前", "Before") : t("改后", "After")}<span>{sizeOf(content)}</span></p>}
        <p className={cx("studio-sheet-text", field === "firstMes" && "studio-prose", tall && !whole && "is-cut")}>
          {content || <span className="is-empty">{t("原来是空的", "It was empty")}</span>}
        </p>
      </div>
    );
  };
  return (
    <section className={cx("studio-change", !taken && "is-refused")} data-field={field}>
      <header className="studio-change-head">
        <Checkbox checked={taken} onChange={onTake}><span className="section-title">{fieldName(field)}</span></Checkbox>
        {!roomy && before && (
          <Segmented label={fieldName(field)} value={side} onChange={setSide}
            options={[{ value: "after", label: t("改后", "After") }, { value: "before", label: t("改前", "Before") }]} />
        )}
      </header>
      <div className={roomy ? "studio-versions" : undefined}>
        {roomy ? <>{text("before")}{text("after")}</> : text(before ? side : "after")}
      </div>
      {tall && <Button kind="plain" size="small" onClick={() => setWhole(!whole)}>{whole ? t("收起", "Show less") : t("看全文", "Show all")}</Button>}
    </section>
  );
}
