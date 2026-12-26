import { useMemo, useState } from "react";
import { Check, Copy, FileJson, Image, TriangleAlert } from "lucide-react";
import { buildWorkshopExportTags, normalizeWorkshopTag } from "../../engine/workshop-tags";
import { exportCard } from "../../state/library";
import { selectSettings } from "../../state/selectors";
import { errorText, notify, useStore } from "../../state/store";
import type { CardExportProtectionOptions, CharacterCard, LorebookEntry } from "../../types/models";
import { Button, Checkbox, Choices, Section, Switch, useUiLanguage } from "../../ui";
import { finishTyping } from "./edits";
import type { Part } from "./parts";
import { bytesOf, gradeOf, MAX_BYTES, secretsIn } from "./release";
import { number } from "./text";
import { Workshop } from "./Workshop";

const TIERS = {
  S: ["典藏长篇", "Grand saga"], A: ["深度剧情", "Deep story"], B: ["标准互动", "Standard"], C: ["轻量小卡", "Small card"],
} as const;

export function Publish({ card, entries, go }: { card: CharacterCard; entries: LorebookEntry[]; go: (part: Part) => void }) {
  const { t } = useUiLanguage();
  const [sealed, setSealed] = useState(false);
  const [options, setOptions] = useState({ keepFirstMesPublic: true, antiLeakGuard: true, allowPlayerStyleTweak: true });
  const protection: CardExportProtectionOptions = sealed ? { level: "sealed", ...options } : { level: "open" };
  const option = (key: keyof typeof options, label: string, help: string) => (
    <Checkbox checked={options[key]} onChange={(on) => setOptions({ ...options, [key]: on })}>
      <span className="switch-text"><span>{label}</span><span className="field-help">{help}</span></span>
    </Checkbox>
  );
  return (
    <>
      <Checks card={card} entries={entries} go={go} />
      <Section title={t("别人拿到后能看到什么", "What others get to see")} className="studio-protection">
        <Choices
          label={t("保护", "Protection")}
          value={sealed ? "sealed" : "open"}
          onChange={(value) => setSealed(value === "sealed")}
          options={[
            { value: "open", label: t("公开", "Open"), help: t("设定、规则、世界书全都能看能改。别的酒馆也能用。", "Everything in it can be read and changed. It works in other apps, too.") },
            { value: "sealed", label: t("保护", "Protected"), help: t("内容加密，只能在这里玩，不能看、不能改、不能再导出。你手里的原稿不变。", "The content is encrypted. It can be played in this app, but not read, changed or exported. Your original stays as it is.") },
          ]}
        />
        {sealed && (
          <div className="studio-options">
            {option("keepFirstMesPublic", t("开场白保持公开", "Keep the opening readable"), t("别人挑卡的时候能先读到第一段。", "People can read the first paragraph before they pick the card."))}
            {option("antiLeakGuard", t("让模型守口如瓶", "Tell the model to keep it secret"), t("玩家在对话里套设定时，模型会拒绝。", "It refuses when a player tries to talk the text out of it."))}
            {option("allowPlayerStyleTweak", t("玩家可以改回复语言", "Players may change the reply language"), t("只有这一个开关，别的都改不了。", "Only this one switch, nothing else."))}
            <p className="field-help">
              {t("加密能挡住看源码的人，挡不住会抓包的人：发给模型时必须解开。密钥和私人信息照样别写进来。",
                "This stops people who look into the file, not those who record network traffic: for the model it has to be opened. So still keep keys and private matters out of it.")}
            </p>
          </div>
        )}
      </Section>
      <SaveAsFile card={card} protection={protection} />
      <Workshop card={card} protection={protection} />
    </>
  );
}

/** What someone who finds this card would miss. Says little when all is there. */
function Checks({ card, entries, go }: { card: CharacterCard; entries: LorebookEntry[]; go: (part: Part) => void }) {
  const { t } = useUiLanguage();
  const scripts = useStore((s) => s.regexScripts);
  const { bytes, grade, secrets } = useMemo(() => ({
    bytes: bytesOf(card, entries, scripts.filter((s) => s.cardId === card.id)),
    grade: gradeOf(card, entries),
    secrets: secretsIn(card, entries),
  }), [card, entries, scripts]);

  const problems: Array<[string, Part]> = [];
  if (secrets.length) problems.push([t(`里面有${secrets.join("、")}，发出去谁都看得到`, `It contains ${secrets.join(" and ")}, for everyone to see`), "who"]);
  if (bytes > MAX_BYTES) problems.push([t(`有 ${number(Math.ceil(bytes / 1000))} KB，工坊最多收 128 KB`, `It is ${number(Math.ceil(bytes / 1000))} KB, and the workshop takes 128 KB at most`), "lore"]);
  if (!card.description.trim()) problems.push([t("还没写是谁", "Nothing says who this is"), "who"]);
  if (!card.firstMes.trim()) problems.push([t("还没有故事的第一段", "The first paragraph is missing"), "opening"]);
  if (!card.avatarAssetId) problems.push([t("没有图片，在工坊里很难被看到", "Without a picture few will notice it"), "who"]);
  if (!card.tagline.trim()) problems.push([t("名字下面少一句介绍", "The line under the name is missing"), "who"]);
  if (card.tags.length < 3) problems.push([t("标签太少，不容易被搜到", "Too few tags to be found"), "notes"]);

  return (
    <Section title={t("发出去之前", "Before you share it")} className="studio-ready">
      <ul className="studio-checks">
        {problems.map(([text, part]) => (
          <li key={text} className="studio-check is-missing">
            <TriangleAlert aria-hidden />
            <span>{text}</span>
            <Button kind="plain" size="small" onClick={() => go(part)}>{t("去补上", "Fix")}</Button>
          </li>
        ))}
        {!problems.length && (
          <li className="studio-check is-ok"><Check aria-hidden /><span>{t("图片、介绍、设定、开头和标签都有了。", "Picture, line, character, opening and tags are all there.")}</span></li>
        )}
      </ul>
      <p className="field-help">
        {t(`按篇幅估是 ${grade.tier} 级，${TIERS[grade.tier][0]}（${grade.score}/100）。工坊看设定多长、世界书多厚、开头写了多少，不评好坏。`,
          `By its size it is grade ${grade.tier}, ${TIERS[grade.tier][1]} (${grade.score}/100). The workshop looks at the length of the text, the lorebook and the opening, not at how good it is.`)}
      </p>
    </Section>
  );
}

function SaveAsFile({ card, protection }: { card: CharacterCard; protection: CardExportProtectionOptions }) {
  const { t } = useUiLanguage();
  const { workshopTag } = useStore(selectSettings);
  const [tagged, setTagged] = useState(true);
  const [busy, setBusy] = useState<"png" | "json" | null>(null);
  const tag = normalizeWorkshopTag(workshopTag);

  const save = async (format: "png" | "json") => {
    setBusy(format);
    try {
      if (await finishTyping()) await exportCard(card.id, format, { tag: tagged ? tag : undefined, protection });
    } finally {
      setBusy(null);
    }
  };
  const copy = async () => {
    const lines = [
      t(`标题：${card.name}`, `Title: ${card.name}`),
      t(`简介：${card.tagline}`, `About: ${card.tagline}`),
      t(`标签：${buildWorkshopExportTags(card.tags, tag).join(", ")}`, `Tags: ${buildWorkshopExportTags(card.tags, tag).join(", ")}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      notify(t("标题、简介和标签已复制。", "Copied the title, line and tags."));
    } catch (err) {
      notify(t(`复制不了：${errorText(err)}`, `Could not copy: ${errorText(err)}`));
    }
  };
  return (
    <Section title={t("存成文件", "Save as a file")} className="studio-files"
      about={t("PNG 是一张带着角色的图，JSON 是文字。两种都能再导入。", "A PNG is a picture that carries the card, a JSON is text. Both can be imported again.")}>
      <div className="studio-buttons">
        <Button icon={<Image />} busy={busy === "png"} disabled={busy !== null} onClick={() => void save("png")}>PNG</Button>
        <Button icon={<FileJson />} busy={busy === "json"} disabled={busy !== null} onClick={() => void save("json")}>JSON</Button>
        <Button kind="plain" icon={<Copy />} onClick={() => void copy()}>{t("复制标题和标签", "Copy title and tags")}</Button>
      </div>
      <Switch checked={tagged} onChange={setTagged} label={t("带上工坊标签", "With the workshop tags")}
        help={t(`加上 #${tag} 等标签，发到别的网站也能在工坊里搜到。`, `Adds #${tag} and others, so that the workshop finds it on other sites, too.`)} />
    </Section>
  );
}
