import { useUiLanguage } from "../../ui";
import { useFeature } from "../../modes/features";
import { useDiscover } from "./store";
import { sourceName } from "./words";

/** Which site gave how many cards, and which gave none. */
export function Sources() {
  const { t, language } = useUiLanguage();
  const answer = useDiscover((s) => s.answer);
  const raw = useFeature("discover.raw");
  if (!answer) return null;
  return (
    <div className="discover-sources">
      <ul>
        {answer.sources.map((source) => (
          <li key={source.source} className={source.ok ? undefined : "is-silent"}>
            <span>{sourceName(source.source)}</span>
            <span className="figure">
              {!source.ok ? t("没有回应", "No answer") : source.cached
                ? t(`${source.count}，刚取过`, `${source.count}, recent`)
                : source.count.toLocaleString(language)}
            </span>
            {raw && source.error && <span className="discover-source-error mono">{source.error}</span>}
          </li>
        ))}
      </ul>
      {answer.filteredOutCount > 0 && (
        <p className="field-help">
          {t(`另有 ${answer.filteredOutCount} 张没过门槛或撞上屏蔽词，没有列出。`,
            `${answer.filteredOutCount} more were left out: too short, or with blocked words.`)}
        </p>
      )}
    </div>
  );
}
