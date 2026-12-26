import { useMemo, useState } from "react";
import { Play, Plus, Trash2 } from "lucide-react";
import { makeId } from "../../db/database";
import type { CharacterCard, StorylineItem } from "../../types/models";
import { Button, confirmDelete, Disclosure, Empty, Sortable, useUiLanguage } from "../../ui";
import { play } from "./actions";
import { editCard } from "./edits";
import { ruleExample, storyExample } from "./examples";
import { Line, Writing } from "./fields";
import { FoldTitle } from "./Opening";
import { firstLine } from "./text";

const inOrder = (stories: readonly StorylineItem[]) => [...stories].sort((a, b) => a.sortOrder - b.sortOrder);

interface Open {
  id: string;
  group: string;
}

/** Storylines under the names of their groups, both in the order of the card. An open one moves when it is closed, not while its group is typed. */
function groupsOf(stories: readonly StorylineItem[], open: Open | null): Array<{ name: string; stories: StorylineItem[] }> {
  const groups = new Map<string, StorylineItem[]>();
  for (const story of inOrder(stories)) {
    const name = story.id === open?.id ? open.group : story.partition.trim();
    groups.set(name, [...(groups.get(name) ?? []), story]);
  }
  return [...groups].map(([name, list]) => ({ name, stories: list }));
}

export function Stories({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const [open, setOpen] = useState<Open | null>(null);
  const groups = useMemo(() => groupsOf(card.storylines, open), [card.storylines, open]);

  const change = (make: (all: StorylineItem[]) => StorylineItem[]) =>
    editCard(card.id, (now) => ({ storylines: make(inOrder(now.storylines)).map((s, sortOrder) => (s.sortOrder === sortOrder ? s : { ...s, sortOrder })) }));

  const add = () => {
    const now = Date.now();
    const story: StorylineItem = {
      id: makeId("sl"), title: "", partition: groups.at(-1)?.name ?? "", sortOrder: card.storylines.length,
      summary: "", freeModeRules: "", firstMes: "", responseFormat: "", createdAt: now, updatedAt: now,
    };
    setOpen({ id: story.id, group: story.partition });
    void change((all) => [...all, story]);
  };

  /** Only the order inside of a group is moved: the group keeps its places in the card. */
  const reorder = (ids: string[]) =>
    void change((all) => {
      const moved = ids.flatMap((id) => all.filter((s) => s.id === id));
      return all.map((s) => (ids.includes(s.id) ? moved.shift()! : s));
    });

  const addButton = <Button icon={<Plus />} onClick={add}>{t("加一条故事线", "Add a storyline")}</Button>;
  if (!card.storylines.length) {
    return (
      <Empty
        title={t("还没有故事线", "No storylines yet")}
        text={t("同一个角色可以有几段不同的故事，各有各的开头。玩家开始前选一条。没有也能玩。", "One character can have several stories, each with its own beginning. The player picks one before starting. A card works without them, too.")}
      >
        {addButton}
      </Empty>
    );
  }
  return (
    <>
      {groups.map((group) => (
        <section key={group.name} className="studio-group">
          {(groups.length > 1 || group.name) && <h3 className="studio-group-name">{group.name || t("没有分组", "No group")}</h3>}
          <Sortable
            className="studio-folds"
            items={group.stories}
            onMove={reorder}
            render={(story, handle) => (
              <div className="studio-story">
                {group.stories.length > 1 && handle}
                <Disclosure
                  className="studio-fold"
                  open={open?.id === story.id}
                  onToggle={(on) => setOpen(on ? { id: story.id, group: story.partition.trim() } : null)}
                  title={<FoldTitle title={story.title || t("还没有名字", "No name yet")} text={open?.id === story.id ? "" : firstLine(story.summary || story.firstMes)} />}
                >
                  <StoryEditor card={card} story={story} groups={groups.map((g) => g.name).filter(Boolean)} change={change} />
                </Disclosure>
              </div>
            )}
          />
        </section>
      ))}
      <div className="studio-add">{addButton}</div>
    </>
  );
}

function StoryEditor({ card, story, groups, change }: {
  card: CharacterCard;
  story: StorylineItem;
  groups: string[];
  change: (make: (all: StorylineItem[]) => StorylineItem[]) => Promise<void>;
}) {
  const { t } = useUiLanguage();
  const example = storyExample();
  const rules = ruleExample();
  const set = (key: "title" | "partition" | "summary" | "firstMes" | "freeModeRules" | "responseFormat") => (text: string) =>
    void change((all) => all.map((s) => (s.id === story.id ? { ...s, [key]: text, updatedAt: Date.now() } : s)));
  const remove = async () => {
    const written = story.title || story.summary || story.firstMes;
    if (written && !(await confirmDelete(t(`删除故事线「${story.title}」？`, `Delete the storyline “${story.title}”?`)))) return;
    await change((all) => all.filter((s) => s.id !== story.id));
  };
  return (
    <div className="studio-stack">
      <div className="studio-pair">
        <Line label={t("名字", "Name")} value={story.title} save={set("title")} example={example.title} autoFocus={!story.title} />
        <Line label={t("分组", "Group")} value={story.partition} save={set("partition")}
          example={groups[0] ?? example.partition}
          help={t("同名的排在一起，比如主线、番外。", "Those with the same name stand together, like Main story or Extras.")} />
      </div>
      <Writing label={t("这条线讲什么", "What it is about")} value={story.summary} save={set("summary")} example={example.summary} rows={3}
        help={t("只有模型看得到完整内容，玩家选的时候看到第一行。", "The model reads all of it. The player sees the first line when choosing.")} />
      <Writing label={t("这条线的第一段", "Its first paragraph")} prose value={story.firstMes} save={set("firstMes")} example={example.firstMes} rows={5}
        help={t("空着就用卡片的开场。", "Left empty, the opening of the card is used.")} />
      <Disclosure title={t("只在这条线用的规则", "Rules for this storyline only")} className="studio-more"
        defaultOpen={Boolean(story.freeModeRules || story.responseFormat)}>
        <div className="studio-stack">
          <Writing label={t("自由行动", "Free play")} value={story.freeModeRules} save={set("freeModeRules")} example={rules.freeModeRules} rows={3}
            help={t("空着就用卡片的。写了就只用这里的。", "Left empty, the one of the card is used. What you write here replaces it.")} />
          <Writing label={t("回复格式", "Reply format")} value={story.responseFormat} save={set("responseFormat")} example={rules.responseFormat} rows={3} />
        </div>
      </Disclosure>
      <div className="studio-fold-foot">
        <Button size="small" icon={<Play />} onClick={() => void play(card.id, story)}>{t("从这条线开始玩", "Play from here")}</Button>
        <Button kind="plain" size="small" icon={<Trash2 />} className="studio-delete" onClick={() => void remove()}>{t("删除", "Delete")}</Button>
      </div>
    </div>
  );
}
