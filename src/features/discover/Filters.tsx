import { useId, type ReactNode } from "react";
import { useFeature } from "../../modes/features";
import { changeContentRating, updateSettings, updateSmallModel } from "../../state/data";
import { openSettings } from "../../state/navigation";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import { ratingAllowsNsfwDiscover } from "../../engine/content-rating";
import { Button, Field, Section, Segmented, Select, Switch, useUiLanguage } from "../../ui";
import { furryOnly } from "./request";
import { setFilters, useDiscover } from "./store";
import { genders, genres, languages, ratings, speciesList, styles, tiers } from "./words";

/** One of many short words, set like the words of a line. */
function Picks<T extends string>({ value, options, onChange, label }: {
  value: T;
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  onChange: (value: T) => void;
  label: string;
}) {
  const at = options.findIndex((o) => o.value === value);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="discover-picks"
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!by) return;
        e.preventDefault();
        const group = e.currentTarget;
        onChange(options[(at + by + options.length) % options.length].value);
        requestAnimationFrame(() => group.querySelector<HTMLElement>("[aria-checked=true]")?.focus());
      }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          className="discover-pick"
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Everything by which the cards can be chosen: the side of a wide screen, a
 * sheet on a phone. `genre` is false where the page has it as tabs.
 */
export function Filters({ genre = true }: { genre?: boolean }) {
  const { t } = useUiLanguage();
  const filters = useDiscover((s) => s.filters);
  const { contentRating, smallModelConfig, discoverBlurCovers } = useStore(selectSettings);
  const rules = useFeature("settings.filter");
  const id = useId();
  const rating = ratings().find((r) => r.value === contentRating);
  return (
    <div className="discover-filters">
      <Segmented
        label={t("卡从哪来", "Source")}
        value={filters.community ? "community" : "sites"}
        options={[
          { value: "sites", label: t("各大站点", "Card sites") },
          { value: "community", label: t("玩家投稿", "Players") },
        ]}
        onChange={(source) => setFilters({ community: source === "community" })}
      />

      {genre && (
        <Section title={t("题材", "Genre")}>
          <Picks label={t("题材", "Genre")} value={filters.genre} options={genres()} onChange={(next) => setFilters({ genre: next })} />
        </Section>
      )}
      <Section title={t("种族", "Species")}>
        <Picks label={t("种族", "Species")} value={filters.species} options={speciesList()} onChange={(species) => setFilters({ species })} />
      </Section>

      <Section title={t("角色", "Character")}>
        <Field label={t("性别", "Gender")}>
          <Segmented label={t("性别", "Gender")} value={filters.gender} options={genders()} onChange={(gender) => setFilters({ gender })} />
        </Field>
        <Field label={t("语言", "Language")}>
          <Segmented label={t("语言", "Language")} value={filters.language} options={languages()} onChange={(language) => setFilters({ language })} />
        </Field>
        <Field label={t("画风", "Style")} help={t("东亚画风会挡下美式低龄卡通和只有兽耳的人类。", "East Asian leaves out western cartoons for children and humans with animal ears.")}>
          <Segmented
            label={t("画风", "Style")}
            value={smallModelConfig.styleStandard || "asian_kemono"}
            options={styles()}
            onChange={(style) => void updateSmallModel({ styleStandard: style as "asian_kemono" | "all_furry" })}
          />
        </Field>
        <Switch
          label={t("只看兽人", "Beast people only")}
          checked={furryOnly(filters)}
          onChange={(on) => setFilters(filters.community ? { furryCommunity: on } : { furrySites: on })}
        />
      </Section>

      <Section title={t("内容", "Content")}>
        <Field label={t("分级", "Rating")} htmlFor={`${id}-rating`} help={rating?.help}>
          <Select id={`${id}-rating`} value={contentRating} options={ratings()} onChange={(next) => void changeContentRating(next)} />
        </Field>
        {ratingAllowsNsfwDiscover(contentRating) && (
          <Switch label={t("只看 18+", "18+ only")} checked={filters.adultOnly} onChange={(adultOnly) => setFilters({ adultOnly })} />
        )}
        {!filters.community && (
          <Field label={t("篇幅和剧情", "Length and story")} htmlFor={`${id}-tier`}>
            <Select
              id={`${id}-tier`}
              value={smallModelConfig.minCraftTier || "A"}
              options={tiers()}
              onChange={(minCraftTier) => void updateSmallModel({ minCraftTier })}
            />
          </Field>
        )}
        <Switch label={t("带世界书", "With a lorebook")} checked={filters.lorebook} onChange={(lorebook) => setFilters({ lorebook })} />
      </Section>

      <Section title={t("显示", "Display")}>
        <Switch
          label={t("名称和简介译成中文", "Translate names into Chinese")}
          checked={smallModelConfig.autoTranslateZh}
          onChange={(autoTranslateZh) => void updateSmallModel({ autoTranslateZh })}
        />
        <Switch
          label={t("模糊封面", "Blur covers")}
          help={t("点一下封面，只显示那一张。", "A tap shows a single cover.")}
          checked={discoverBlurCovers}
          onChange={(on) => void updateSettings({ discoverBlurCovers: on })}
        />
      </Section>

      {rules && (
        <Button kind="plain" className="discover-rules" onClick={() => openSettings("filter")}>
          {t("屏蔽词、屏蔽作者和门槛", "Blocked words, authors and limits")}
        </Button>
      )}
    </div>
  );
}
