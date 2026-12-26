import { useMemo, useState } from "react";
import { Download, Lock, MoreHorizontal, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { makeId } from "../../../db/database";
import { isSealedCard } from "../../../engine/card-crypto";
import { clearCardLorebooks, deleteLorebook } from "../../../state/data";
import { useContextPreview } from "../../../state/runtime";
import { selectCardMap, selectScopedLorebooks, selectSession, selectSessionCardIds } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import type { CharacterCard, LorebookEntry } from "../../../types/models";
import {
  Button,
  confirmDelete,
  cx,
  IconButton,
  List,
  MenuButton,
  Row,
  Section,
  TextInput,
  useUiLanguage,
} from "../../../ui";
import { Pages, usePage } from "../parts/Page";
import { RowSwitch } from "../parts/RowSwitch";
import { patchEntry } from "../parts/save";
import { usePickFiles } from "../parts/usePickFiles";
import { EntryPage } from "./EntryPage";
import { exportLorebook, importLorebook } from "./files";
import { entryLine, entryState } from "./words";

const blank = (cardId: string | null): LorebookEntry => ({
  id: makeId("lb"), cardId, title: "", content: "", mode: "keyword", keys: [], useRegex: false, caseSensitive: false,
  scanDepth: 4, order: 100, position: "after_char", depth: 4, role: "system", sticky: 0, cooldown: 0, enabled: true, updatedAt: Date.now(),
});

export function LoreTab() {
  const { t } = useUiLanguage();
  const session = useStore(selectSession);
  const cards = useStore(selectCardMap);
  const ids = useStore(selectSessionCardIds);
  const entries = useStore(selectScopedLorebooks);
  const preview = useContextPreview();
  const { page, open, close } = usePage<LorebookEntry>();
  const [query, setQuery] = useState("");
  const [onlySent, setOnlySent] = useState(false);
  const { pick, input } = usePickFiles(".json,.txt,.md");

  const hits = useMemo(
    () => preview && new Map(preview.triggeredLorebook.map((hit) => [hit.entry.id, hit])),
    [preview]
  );
  const state = (entry: LorebookEntry) => entryState(entry, hits, session);
  const words = query.trim().toLowerCase();
  const shown = entries
    .filter((entry) => !words || [entry.title, entry.content, ...entry.keys].some((text) => text.toLowerCase().includes(words)))
    .filter((entry) => !onlySent || hits?.has(entry.id))
    .sort((a, b) => b.order - a.order || a.title.localeCompare(b.title));
  const owners: Array<CharacterCard | null> = [...[...ids].flatMap((id) => cards.get(id) ?? []), null];

  const remove = async (entry: LorebookEntry) => {
    if (!(await confirmDelete(t(`删除「${entry.title}」？`, `Delete “${entry.title}”?`)))) return;
    close();
    await deleteLorebook(entry.id);
  };
  const clear = async (card: CharacterCard, n: number) => {
    const sure = await confirmDelete(
      t(`清空「${card.name}」的世界书？`, `Clear the lorebook of ${card.name}?`),
      t(`会删除全部 ${n} 条，不能找回。`, `Deletes all ${n} entries for good.`)
    );
    if (sure) await clearCardLorebooks(card.id);
  };

  const saved = page && entries.find((entry) => entry.id === page.id);
  const edited = saved ?? page;
  return (
    <Pages
      page={edited && (
        <EntryPage entry={edited} isFresh={!saved} state={state(edited).text} onBack={close} onDelete={() => void remove(edited)} />
      )}
    >
      <div className="lore-top">
        {entries.length > 0 && (
          <div className="bench-search">
            <Search aria-hidden />
            <TextInput type="search" value={query} onChange={setQuery} aria-label={t("搜索世界书", "Search the lorebook")}
              placeholder={t("搜名字、触发词和内容", "Search names, keywords and text")} />
            {query && <IconButton size="small" label={t("清除", "Clear")} onClick={() => setQuery("")}><X /></IconButton>}
          </div>
        )}
        {hits && (
          <div className="lore-now" data-count={hits.size}>
            <p>
              {hits.size
                ? t(`下一条消息会带上 ${hits.size} 条。`, `${hits.size} go with the next message.`)
                : t("下一条消息不带任何条目。", "None go with the next message.")}
            </p>
            {(hits.size > 0 || onlySent) && (
              <Button size="small" kind="plain" aria-pressed={onlySent} onClick={() => setOnlySent(!onlySent)}>
                {onlySent ? t("看全部", "Show all") : t("只看这些", "Show these")}
              </Button>
            )}
          </div>
        )}
      </div>

      {owners.map((card) => {
        const owner = card?.id ?? null;
        const all = entries.filter((entry) => entry.cardId === owner);
        const rows = shown.filter((entry) => entry.cardId === owner);
        const name = card ? card.name : t("所有对话", "All chats");
        const sealed = isSealedCard(card);
        if ((words || onlySent) && !rows.length) return null;
        return (
          <Section
            key={owner ?? "global"}
            title={name}
            about={card ? undefined : t("不管和谁聊都有效。", "In force whoever you play with.")}
            action={!sealed && (
              <span className="bench-tools">
                <IconButton label={t(`给「${name}」加一条`, `New entry for ${name}`)} onClick={() => open(blank(owner))}><Plus /></IconButton>
                <MenuButton
                  label={t(`「${name}」的世界书`, `Lorebook of ${name}`)}
                  icon={<MoreHorizontal />}
                  items={[
                    {
                      label: t("导入", "Import"),
                      help: t("SillyTavern 世界书，或每行一条的文本", "SillyTavern world info, or text with one entry per line"),
                      icon: <Upload />,
                      onSelect: () => pick(([file]) => void importLorebook(file, owner)),
                    },
                    all.length > 0 && {
                      label: t("导出", "Export"), icon: <Download />,
                      onSelect: () => void exportLorebook(all, card ? card.name : t("全局世界书", "Global lorebook")),
                    },
                    card && all.length > 0 && {
                      label: t("清空", "Clear"), icon: <Trash2 />, danger: true, separated: true,
                      onSelect: () => void clear(card, all.length),
                    },
                  ]}
                />
              </span>
            )}
          >
            {sealed ? (
              <p className="lore-sealed">
                <Lock aria-hidden />
                {t(`作者保护了这张卡的 ${card!.protection!.sealedLorebookCount} 条世界书。它们照常生效，只是不能查看和修改。`,
                  `Its author protected the ${card!.protection!.sealedLorebookCount} entries of this card. They work as usual, but can't be read or changed.`)}
              </p>
            ) : rows.length ? (
              <List>
                {rows.map((entry) => {
                  const { sent } = state(entry);
                  return (
                    <Row
                      key={entry.id}
                      className={cx("lore-row", !entry.enabled && "is-off")}
                      lead={<span className={cx("lore-dot", hits && sent && "is-sent")} role="img" aria-label={sent ? t("会带上", "Sent") : t("不带", "Not sent")} />}
                      title={entry.title || entry.keys[0] || t("没有名字", "No name")}
                      text={entryLine(entry)}
                      onClick={() => open(entry)}
                      end={
                        <RowSwitch checked={entry.enabled} label={t(`启用「${entry.title}」`, `Use ${entry.title}`)}
                          onChange={(enabled) => void patchEntry(entry.id, { enabled })} />
                      }
                    />
                  );
                })}
              </List>
            ) : (
              <p className="field-help">{t("还没有条目。", "No entries yet.")}</p>
            )}
          </Section>
        );
      })}
      {(words || onlySent) && !shown.length && (
        <p className="field-help">{words ? t(`没有找到「${query.trim()}」。`, `Nothing found for “${query.trim()}”.`) : t("现在没有会带上的条目。", "Nothing is sent now.")}</p>
      )}
      {input}
    </Pages>
  );
}
