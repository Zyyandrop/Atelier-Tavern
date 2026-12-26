import { useMemo } from "react";
import { BookOpen, ChevronRight, Files, Regex } from "lucide-react";
import { estimateTokensRough } from "../../../engine/prompt-assembler";
import { openWorkbench } from "../../../state/navigation";
import { selectAllowedRegexOwners, selectLorebookCounts } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import type { CardAssetRef, CharacterCard } from "../../../types/models";
import { Disclosure, List, Row, Section, tr, useUiLanguage } from "../../../ui";
import { count } from "../parts/model";

const assetKind = (kind: CardAssetRef["type"]): string =>
  ({
    icon: tr("头像", "Picture"),
    portrait: tr("立绘", "Portrait"),
    background: tr("背景", "Background"),
    "x-risu-asset": tr("素材", "Asset"),
    other: tr("别的", "Other"),
  })[kind];

/** What comes with a card, and where to look at it. */
export function Brings({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const entries = useStore(selectLorebookCounts)[card.id] ?? 0;
  const scripts = useStore((s) => s.regexScripts.filter((r) => r.cardId === card.id).length);
  const mayRun = useStore(selectAllowedRegexOwners).has(card.id);
  const tokens = useMemo(
    () => [card.description, card.personality, card.scenario, card.systemPrompt, card.mesExample,
      card.postHistoryInstructions, card.responseFormat, card.freeModeRules]
      .reduce((sum, text) => sum + estimateTokensRough(text ?? ""), 0),
    [card]
  );
  return (
    <Section
      title={t("它带来的", "What it brings")}
      about={t(`设定约 ${count(tokens)} tokens，每条消息都会带上。`, `Its text is about ${count(tokens)} tokens, sent with every message.`)}
    >
      <List>
        <Row
          lead={<BookOpen />}
          title={t("世界书", "Lorebook")}
          meta={t(`${entries} 条`, String(entries))}
          onClick={() => openWorkbench("lorebook")}
          end={<ChevronRight className="bench-go" aria-hidden />}
        />
        <Row
          lead={<Regex />}
          title={t("正则脚本", "Scripts")}
          text={scripts > 0 && !mayRun ? t("你还没有允许它们运行", "You have not allowed them to run") : undefined}
          meta={t(`${scripts} 条`, String(scripts))}
          onClick={() => openWorkbench("regex")}
          end={<ChevronRight className="bench-go" aria-hidden />}
        />
      </List>
      {card.assets.length > 0 && (
        <Disclosure title={t("内嵌的图片和文件", "Pictures and files inside")} meta={card.assets.length}>
          <ul className="card-assets">
            {card.assets.map((asset, i) => (
              <li key={`${asset.assetId}-${i}`}>
                <Files aria-hidden />
                <span className="card-asset-name">{asset.name || asset.uri}</span>
                <span className="row-meta">{assetKind(asset.type)} · {asset.ext.toUpperCase()}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </Section>
  );
}
