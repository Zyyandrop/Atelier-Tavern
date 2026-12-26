import { presetSupportsGeminiFlex } from "../../engine/provider-catalog";
import { patchApiPreset, patchSession, updateSettings } from "../../state/data";
import { isWebSearchOn, selectSession, selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { ApiPreset } from "../../types/models";
import { Field, Segmented, Switch, useUiLanguage } from "../../ui";
import { LENGTHS, lengthOf, styleOf, STYLES, thinkingOptions } from "./words";

export function LengthField({ preset }: { preset: ApiPreset }) {
  const { t } = useUiLanguage();
  return (
    <Field
      label={t("回复长度", "Reply length")}
      help={t("一条回复最多能写到这么长。写到一半停住时选长一档。", "The most a reply may take. If replies stop halfway, go one longer.")}
    >
      <Segmented
        label={t("回复长度", "Reply length")}
        value={lengthOf(preset.maxTokens || 8192).tokens}
        options={LENGTHS.map((l) => ({ value: l.tokens, label: l.label() }))}
        onChange={(maxTokens) => void patchApiPreset({ maxTokens })}
      />
    </Field>
  );
}

export function StyleField({ preset }: { preset: ApiPreset }) {
  const { t } = useUiLanguage();
  return (
    <Field
      label={t("文风", "Writing style")}
      help={t("稳重更守设定，奔放更出人意料。", "Steady keeps to the card, bold surprises more.")}
    >
      <Segmented
        label={t("文风", "Writing style")}
        value={styleOf(preset).id}
        options={STYLES.map((s) => ({ value: s.id, label: s.label() }))}
        onChange={(id) => {
          const style = STYLES.find((s) => s.id === id);
          if (style) void patchApiPreset({ temperature: style.temperature, topP: style.topP });
        }}
      />
    </Field>
  );
}

export function ThinkingField({ preset }: { preset: ApiPreset }) {
  const { t } = useUiLanguage();
  const { allowEnglishThinkingGlobal } = useStore(selectSettings);
  const on = preset.thinkingEffort !== "off";
  return (
    <>
      <Field
        label={t("先想再写", "Think before writing")}
        help={t("想得多，伏笔和逻辑更稳，也更慢、更贵。", "More thinking keeps the plot straight, and is slower and costs more.")}
      >
        <Segmented
          label={t("先想再写", "Think before writing")}
          value={preset.thinkingEffort || "off"}
          options={thinkingOptions()}
          onChange={(thinkingEffort) => void patchApiPreset({ thinkingEffort })}
        />
      </Field>
      {on && (
        <Switch
          label={t("可以用英文想", "May think in English")}
          help={t("只对英文角色卡有用。正文还是中文。", "Only matters for English cards with Chinese replies.")}
          // The engine asks both: the app and the connection.
          checked={allowEnglishThinkingGlobal && preset.allowEnglishThinking}
          onChange={(allow) => {
            void patchApiPreset({ allowEnglishThinking: allow });
            if (allow && !allowEnglishThinkingGlobal) void updateSettings({ allowEnglishThinkingGlobal: true });
          }}
        />
      )}
    </>
  );
}

/** For the open chat, if there is one and `always` isn't asked. Otherwise for every new chat. */
export function WebField({ preset, always }: { preset: ApiPreset; always?: boolean }) {
  const { t } = useUiLanguage();
  const open = useStore(selectSession);
  const session = always ? null : open;
  return (
    <Switch
      label={t("联网", "Web search")}
      help={
        session
          ? t("只管现在这段对话。角色可以查网上的东西。", "For this chat only. The model may look things up.")
          : t("新对话默认打开。角色可以查网上的东西。", "On for new chats. The model may look things up.")
      }
      checked={isWebSearchOn(session, preset)}
      onChange={(on) =>
        void (session ? patchSession(session.id, { webSearchEnabled: on }) : patchApiPreset({ enableWebSearch: on }))
      }
    />
  );
}

/** Always there, so that one can find it. Only some models of Google know it. */
export function FlexField({ preset }: { preset: ApiPreset }) {
  const { t } = useUiLanguage();
  const able = presetSupportsGeminiFlex(preset);
  return (
    <Switch
      label={t("Flex 档位", "Flex tier")}
      help={
        able
          ? t("大约半价，忙的时候要排队，回复会变慢。", "About half the price. Replies may have to queue.")
          : t("换成支持的 Google 模型后可以打开。", "Needs a Google model that supports it.")
      }
      disabled={!able}
      checked={able && Boolean(preset.enableGeminiFlex)}
      onChange={(enableGeminiFlex) => void patchApiPreset({ enableGeminiFlex })}
    />
  );
}
