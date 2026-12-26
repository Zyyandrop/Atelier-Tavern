import type { PersonaNsfwTier, PersonaWorldMode } from "../../../engine/persona-generator";
import { PERSONA_NSFW_TIERS } from "../../../engine/persona-generator";
import { CONTENT_RATING_OPTIONS } from "../../../engine/content-rating";
import { getAdaptiveModelsForPreset } from "../../../engine/provider-catalog";
import { useFeature } from "../../../modes/features";
import { changeContentRating } from "../../../state/data";
import { selectApiPreset, selectCard, selectSettings } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import type { ThinkingEffort } from "../../../types/models";
import { Checkbox, Disclosure, Field, Select, TextInput, tr, useFieldId, useUiLanguage } from "../../../ui";
import { count } from "../parts/model";
import type { PersonaDraft } from "./usePersonaDraft";

const WORLDS: ReadonlyArray<{ id: PersonaWorldMode; name: () => string; about: () => string }> = [
  {
    id: "current_card",
    name: () => tr("贴合这段故事", "Fits this story"),
    about: () => tr("读一遍这张角色卡，写一个属于那个世界的人。", "Reads the card and writes someone who belongs in its world."),
  },
  {
    id: "standard",
    name: () => tr("自由", "Free"),
    about: () => tr("按你说的写，包括来历、家庭和住处。", "Written as you say, with past, family and home."),
  },
  {
    id: "simple",
    name: () => tr("只写人，不写来历", "The person, not the past"),
    about: () => tr("适合已经给你安排了身份的角色卡。", "For cards that already give you a place in the story."),
  },
  {
    id: "custom_world",
    name: () => tr("我指定世界观", "A world of my choice"),
    about: () => tr("古风、学院、星际，或某部作品。", "Old China, a school of magic, space, or a known work."),
  },
];

const TIERS: Record<PersonaNsfwTier, { name: () => string; about: () => string }> = {
  none: {
    name: () => tr("纯净", "None"),
    about: () => tr("不写任何与性有关的内容。", "Nothing sexual."),
  },
  light: {
    name: () => tr("轻暧昧", "Light romance"),
    about: () => tr("只含蓄地写对感情的看法和界限。", "Only views on love and boundaries, with restraint."),
  },
  normal: {
    name: () => tr("少量", "A little"),
    about: () => tr("人物为主，成人内容简短带过。", "The person first, adult details in brief."),
  },
  medium: {
    name: () => tr("一半一半", "Balanced"),
    about: () => tr("日常和成人内容一样详细。", "Daily life and adult details in equal measure."),
  },
  extreme: {
    name: () => tr("以成人内容为主", "Mostly adult"),
    about: () => tr("成人内容最详细。", "Adult details in full."),
  },
};

export function HelperOptions({ draft }: { draft: PersonaDraft }) {
  const { t } = useUiLanguage();
  const canRate = useFeature("bench.rating");
  const canChooseModel = useFeature("model.choices");
  const card = useStore(selectCard);
  const preset = useStore(selectApiPreset);
  const { contentRating } = useStore(selectSettings);
  const worldId = useFieldId();
  const tierId = useFieldId();
  const { config, setConfig } = draft;
  const world = WORLDS.find((w) => w.id === config.worldMode)!;
  const tier = PERSONA_NSFW_TIERS.find((x) => x.id === config.nsfwTier)!;
  const ratingName = CONTENT_RATING_OPTIONS.find((o) => o.id === tier.syncedRating)!.shortLabel;

  return (
    <div className="bench-form">
      <Field label={t("世界", "World")} htmlFor={worldId} help={world.about()}>
        <Select
          id={worldId}
          value={config.worldMode}
          onChange={(worldMode) => setConfig({ worldMode })}
          options={WORLDS.filter((w) => w.id !== "current_card" || card).map((w) => ({ value: w.id, label: w.name() }))}
        />
      </Field>
      {config.worldMode === "custom_world" && (
        <TextInput
          aria-label={t("世界观", "World")}
          value={config.customWorldHint}
          onChange={(customWorldHint) => setConfig({ customWorldHint })}
          placeholder={t("比如：蒸汽时代的港口城市", "Such as: a port city in the age of steam")}
        />
      )}
      {canRate && (
        <Field
          label={t("成人内容", "Adult content")}
          htmlFor={tierId}
          help={`${TIERS[tier.id].about()} ${t(`整个应用的分级会一起设为 ${ratingName}。`, `Sets the rating of the whole app to ${tier.syncedRating}.`)}`}
        >
          <Select
            id={tierId}
            value={config.nsfwTier}
            onChange={(nsfwTier) => {
              setConfig({ nsfwTier });
              const { syncedRating } = PERSONA_NSFW_TIERS.find((x) => x.id === nsfwTier)!;
              if (syncedRating !== contentRating) void changeContentRating(syncedRating);
            }}
            options={PERSONA_NSFW_TIERS.map((x) => ({ value: x.id, label: TIERS[x.id].name() }))}
          />
        </Field>
      )}
      <div>
        <Checkbox checked={config.skipQuestions} onChange={(skipQuestions) => setConfig({ skipQuestions })}>
          {t("不要问我，直接写", "Ask nothing, just write")}
        </Checkbox>
        <Checkbox checked={config.includeCompanions} onChange={(includeCompanions) => setConfig({ includeCompanions })}>
          {t("也写身边的人，每人给两个版本", "Add the people around me, two versions of each")}
        </Checkbox>
      </div>
      {canChooseModel && (
        <Disclosure title={t("模型和长度", "Model and length")}>
          <div className="bench-form">
            <Field label={t("模型", "Model")}>
              <Select
                label={t("模型", "Model")}
                value={draft.model}
                onChange={draft.setModel}
                options={getAdaptiveModelsForPreset(preset).map((m) => ({ value: m.id, label: m.shortLabel }))}
              />
            </Field>
            <Field label={t("最多写多长", "Longest answer")} help={t("以 token 计。太短时档案会断在半路。", "In tokens. Too low, and the profile breaks off.")}>
              <Select
                label={t("最多写多长", "Longest answer")}
                value={String(draft.maxTokens)}
                onChange={(value) => draft.setMaxTokens(Number(value))}
                options={[...new Set([4096, 8192, 16384, 32768, draft.maxTokens])].sort((a, b) => a - b)
                  .map((n) => ({ value: String(n), label: count(n) }))}
              />
            </Field>
            <Field label={t("先思考", "Think first")}>
              <Select<ThinkingEffort>
                label={t("先思考", "Think first")}
                value={draft.thinking}
                onChange={draft.setThinking}
                options={[
                  { value: "off", label: t("不思考，最快", "No, fastest") },
                  { value: "low", label: t("想一下", "A little") },
                  { value: "medium", label: t("仔细想", "More") },
                ]}
              />
            </Field>
          </div>
        </Disclosure>
      )}
    </div>
  );
}
