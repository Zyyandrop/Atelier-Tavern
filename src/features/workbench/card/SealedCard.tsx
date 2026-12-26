import { Lock } from "lucide-react";
import type { CharacterCard } from "../../../types/models";
import { Section, Tag, useUiLanguage } from "../../../ui";
import { count } from "../parts/model";
import { CardFace } from "./CardHead";

/** Of a protected card only what its author left open. */
export function SealedCard({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const seal = card.protection!;
  const parts = [
    [seal.sealedLorebookCount, t("条世界书", "lorebook entries")],
    [seal.sealedRegexCount, t("条正则", "scripts")],
    [seal.sealedStorylineCount, t("条故事线", "storylines")],
  ].flatMap(([n, name]) => (n ? [`${n} ${name}`] : []));
  return (
    <Section>
      <CardFace card={card} />
      {card.tags.length > 0 && (
        <div className="bench-tags">{card.tags.map((tag) => <Tag key={tag}>{tag}</Tag>)}</div>
      )}
      <div className="card-seal">
        <Lock aria-hidden />
        <div>
          <p>{t("作者保护了这张卡：可以玩，不能查看、修改或导出原文。", "Its author protected this card: it can be played, but not read, changed or exported.")}</p>
          <p className="field-help">
            {t("里面有", "Inside: ")}
            {[...parts, t(`约 ${count(seal.estimatedSealedTokens)} tokens 的设定`, `about ${count(seal.estimatedSealedTokens)} tokens of text`)].join(t("、", ", "))}
          </p>
          <p className="field-help">{t("模型、身份和回复长度照常可以换。", "Model, persona and length of replies are still yours to choose.")}</p>
        </div>
      </div>
    </Section>
  );
}
