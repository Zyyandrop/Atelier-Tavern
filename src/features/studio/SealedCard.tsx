import { ArrowLeft, Lock, MoreHorizontal, Play, Trash2 } from "lucide-react";
import { useAssetUrl } from "../../hooks/useAssetUrl";
import { useFeature } from "../../modes/features";
import { closeDetail, WIDE } from "../../state/navigation";
import type { CharacterCard } from "../../types/models";
import { Button, IconButton, MenuButton, Section, Tag, useMedia, useUiLanguage } from "../../ui";
import { askToDelete, play } from "./actions";
import { Series } from "./Notes";
import { LosslessSwitch } from "./Rules";
import { number } from "./text";

/** Someone else's card whose author closed it: what may be seen, and why no more. */
export function SealedCard({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const wide = useMedia(WIDE);
  const series = useFeature("studio.series");
  const url = useAssetUrl(card.avatarAssetId);
  const seal = card.protection!;
  const inside = [
    seal.sealedLorebookCount > 0 && t(`${number(seal.sealedLorebookCount)} 条世界书`, `${number(seal.sealedLorebookCount)} lorebook entries`),
    seal.sealedStorylineCount > 0 && t(`${number(seal.sealedStorylineCount)} 条故事线`, `${number(seal.sealedStorylineCount)} storylines`),
    seal.sealedRegexCount > 0 && t(`${number(seal.sealedRegexCount)} 条正则`, `${number(seal.sealedRegexCount)} scripts`),
  ].filter(Boolean);
  const playButton = <Button kind="primary" icon={<Play />} word="PLAY" className="studio-play" onClick={() => void play(card.id)}>{t("开始玩", "Play")}</Button>;

  return (
    <div className="studio scroll is-sealed">
      <header className="page-bar studio-bar">
        {!wide && <IconButton label={t("返回", "Back")} onClick={closeDetail}><ArrowLeft /></IconButton>}
        <div className="studio-bar-title">
          <span className="studio-bar-name">{card.name}</span>
          <span className="studio-saving"><Lock aria-hidden />{t("保护卡", "Protected")}</span>
        </div>
        <MenuButton label={t("更多", "More")} icon={<MoreHorizontal />}
          items={[{ label: t("删除这张卡", "Delete this card"), icon: <Trash2 />, danger: true, onSelect: () => void askToDelete(card) }]} />
        {wide && playButton}
      </header>
      <div className="studio-body">
        <article className="studio-page">
          <div className="studio-hero">
            {url && <div className="studio-picture"><img src={url} alt="" /></div>}
            <div className="studio-hero-text">
              <h2 className="studio-name">{card.name}</h2>
              {card.tagline && <p className="studio-line">{card.tagline}</p>}
              {card.creator && <p className="field-help">{t(`作者：${card.creator}`, `By ${card.creator}`)}</p>}
              {card.tags.length > 0 && <div className="studio-tags">{card.tags.map((tag) => <Tag key={tag}>{tag}</Tag>)}</div>}
            </div>
          </div>
          <Section title={t("为什么看不到更多", "Why there is no more to see")} className="studio-closed">
            <p>
              {t("作者把这张卡加密了。你可以玩，但不能读它的设定、改它，或者再导出。", "The author encrypted this card. You can play it, but not read the text behind it, change it or export it.")}
            </p>
            <p className="field-help">
              {t(`里面有${["角色设定", ...inside].join("、")}，约 ${number(seal.estimatedSealedTokens)} token。只在发给模型的那一刻解开，不会存成明文。`,
                `Inside: ${["the character", ...inside].join(", ")}, about ${number(seal.estimatedSealedTokens)} tokens. It is opened only for the moment it goes to the model, and never stored in the clear.`)}
            </p>
          </Section>
          {card.firstMes.trim() && (
            <Section title={t("故事这样开始", "How the story begins")} className="studio-closed">
              <p className="studio-prose studio-quote">{card.firstMes}</p>
            </Section>
          )}
          {seal.allowPlayerStyleTweak && (
            <Section title={t("你可以改的", "What you can change")}><LosslessSwitch card={card} /></Section>
          )}
          {series && <Series card={card} />}
        </article>
      </div>
      {!wide && <footer className="studio-foot">{playButton}</footer>}
    </div>
  );
}
