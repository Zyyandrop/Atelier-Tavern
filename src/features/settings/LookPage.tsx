import { useEffect, useId, useRef, useState } from "react";
import { LOOKS } from "../../looks";
import { MODES, selectHiddenActive } from "../../modes/features";
import { isExperimental } from "../../modes/looks";
import { chooseLook, offerExperimentalLooks, updateSettings } from "../../state/data";
import { isLit, isPolished, MIRROR } from "../../looks/reality";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import { Button, Choices, cx, Field, Section, Segmented, Slider, Switch, useUiLanguage, type UiLanguage } from "../../ui";
import type { UiStyle } from "../../types/models";
import { move } from "../../ui/transition";
import { LookSample } from "./LookSample";
import { NeedsTable } from "./NeedsTable";
import { SupportNote } from "./SupportNote";

export function ModeChoice() {
  const { t } = useUiLanguage();
  const { uiMode } = useStore(selectSettings);
  return (
    <div className="mode-tickets">
      <Choices
        label={t("界面模式", "Mode")}
        value={uiMode}
        options={MODES.map((mode) => ({ value: mode.id, label: mode.name(), help: mode.about() }))}
        onChange={(mode) => void updateSettings({ uiMode: mode })}
      />
    </div>
  );
}

export function LookChoice() {
  const { t } = useUiLanguage();
  const { uiStyle, theme, experimentalLooks, lastExperimentalLook, supportNoteOff } = useStore(selectSettings);
  const name = useId();
  const [thanks, setThanks] = useState(false);
  const change = (run: () => Promise<void>) => move("look", () => void run());
  // The look is on before the question comes, so nobody has to answer it to wear it
  const pick = (look: UiStyle) => void change(() => chooseLook(look)).then(() => isExperimental(look) && !supportNoteOff && setThanks(true));
  // Worn when the experimental mode was switched off
  const last = experimentalLooks && lastExperimentalLook && LOOKS.find((look) => look.id === lastExperimentalLook);
  return (
    <div className="look-choice">
      <div role="radiogroup" aria-label={t("外观", "Look")} className="look-samples">
        {LOOKS.filter((look) => experimentalLooks || !isExperimental(look.id)).map((look) => (
          <label key={look.id} className={cx("look-option", look.id === uiStyle && "is-current")}>
            <input
              type="radio"
              name={name}
              checked={look.id === uiStyle}
              onChange={() => pick(look.id)}
              aria-label={look.name()}
            />
            <span className="look-frame"><LookSample look={look.id} theme={theme} /></span>
            <span className="look-name">{look.name()}</span>
          </label>
        ))}
      </div>
      <p className="field-help">{LOOKS.find((look) => look.id === uiStyle)?.about()}</p>
      {last && last.id !== uiStyle && (
        <Button size="small" className="look-again" onClick={() => pick(last.id)}>
          {t(`换回上次的 ${last.name()}`, `Back to ${last.name()}`)}
        </Button>
      )}
      <Segmented
        label={t("光线", "Light")}
        value={theme}
        options={[
          { value: "light", label: t("浅色", "Light") },
          { value: "dark", label: t("深色", "Dark") },
        ]}
        onChange={(light) => void change(() => updateSettings({ theme: light }))}
      />
      <SupportNote look={uiStyle} open={thanks} onClose={() => setThanks(false)} />
    </div>
  );
}

/** Unfinished looks, for whoever wants to see them already. */
function ExperimentalMode() {
  const { t } = useUiLanguage();
  const { uiStyle, experimentalLooks } = useStore(selectSettings);
  const turn = (on: boolean) => {
    if (!on && isExperimental(uiStyle)) void move("look", () => void offerExperimentalLooks(false));
    else void offerExperimentalLooks(on);
  };
  return (
    <Switch
      label={t("实验模式", "Experimental mode")}
      help={t("打开后可以换上 1999 和 2077 两套外观，还在打磨中。", "Adds two more looks, 1999 and 2077. They are still being polished.")}
      checked={experimentalLooks}
      onChange={turn}
    />
  );
}

/** 1999 and 2077 draw a scene behind their pages. Without it they are as light as the other looks. */
function EnergySaving() {
  const { t } = useUiLanguage();
  const { energySaving } = useStore(selectSettings);
  return (
    <Switch
      label={t("节能模式", "Energy saver")}
      help={t("去掉 1999 和 2077 背后的 3D 场景，换成一张静止的背景。手机上更流畅，也更省电。", "Takes away the 3D scene behind 1999 and 2077 and leaves a still picture. Smoother on phones, and easier on the battery.")}
      checked={energySaving}
      onChange={(on) => void move("look", () => void updateSettings({ energySaving: on }))}
    />
  );
}

const percent = (x: number) => `${Math.round(x * 100)}%`;

/** What stands on something polished is seen in it once more. A switch of its own, with or without real light. */
function Mirroring() {
  const { t } = useUiLanguage();
  const { realism } = useStore(selectSettings);
  const [now, setNow] = useState(realism);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => setNow(realism), [realism]);
  const change = (part: Partial<typeof realism>) => {
    const next = { ...now, ...part };
    setNow(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void updateSettings({ realism: next }), 90);
  };
  const name = t("平面反射", "Reflections");
  return (
    <>
      <Switch
        label={name}
        help={t("1999 的漆盘和 2077 的玻璃台会映出上面的东西。", "The lacquered tray of 1999 and the glass plate of 2077 mirror what stands on them.")}
        checked={now.mirrorOn ?? false}
        onChange={(mirrorOn) => change({ mirrorOn })}
      />
      {now.mirrorOn && (
        <div className="mirror-slider">
          <Field label={t("反射强度", "Strength")}>
            <Slider label={t("反射强度", "Strength")} value={now.mirror ?? MIRROR} min={0} max={1} step={0.05} format={percent} onChange={(mirror) => change({ mirror })} />
          </Field>
        </div>
      )}
    </>
  );
}

/** Two sliders, because some want the light and not the scratches. The numbers follow the finger, the pictures a moment later. */
function RealThings() {
  const { t } = useUiLanguage();
  const { realism, uiStyle } = useStore(selectSettings);
  const [now, setNow] = useState(realism);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => setNow(realism), [realism]);
  const later = (change: Partial<typeof realism>, ms: number, put: (save: () => void) => void) => {
    const next = { ...now, ...change };
    setNow(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => put(() => void updateSettings({ realism: next })), ms);
  };
  const slide = (change: Partial<typeof realism>) => later(change, 90, (save) => save());
  // First the sliders open and push the rest down, then the light changes. Both at once would show the page twice
  const turn = (on: boolean) => later({ on }, 420, (save) => void move("look", save));
  // The fine edition has light, and nothing in it is worn
  const fine = uiStyle === "premium_default";
  return (
    <>
      <Switch
        label={fine ? t("真实光影", "Real light") : t("真实光影和真实磨损", "Real light and real wear")}
        help={fine ? t("整个页面由一盏灯照亮：晚上是桌边的灯，白天是照进窗子的阳光，影子也更长更软。", "One lamp lights the whole page: at night the one on the desk, by day the sun through a window. Shadows get longer and softer.") : t("1999 和 2077 只留一盏主灯，该暗的地方就暗，像电影里那样。1999 的东西上还看得出用过的痕迹：磨亮的边、划痕、水印和灰。", "1999 and 2077 keep one main lamp, and what it does not reach stays dark, as in a film. In 1999 things also show that they have been used: worn edges, scratches, rings and dust.")}
        checked={now.on}
        onChange={turn}
      />
      {now.on && (
        <div className="real-sliders">
          <Field label={t("真实光影", "Real light")}>
            <Slider label={t("真实光影", "Real light")} value={now.light} min={0} max={1} step={0.05} format={percent} onChange={(light) => slide({ light })} />
          </Field>
          {!fine && (
            <Field label={t("真实磨损", "Real wear")}>
              <Slider label={t("真实磨损", "Real wear")} value={now.wear} min={0} max={1} step={0.05} format={percent} onChange={(wear) => slide({ wear })} />
            </Field>
          )}
          {!fine && uiStyle !== "1999" && (
            <p className="field-help">
              {uiStyle === "2077" ? t("2077 里的东西都是新的，磨损只在 1999 里看得到。", "Everything in 2077 is new. Wear shows in 1999 only.") : t("换上 1999 或 2077 就能看到。", "Put on 1999 or 2077 to see it.")}
            </p>
          )}
        </div>
      )}
    </>
  );
}

export function LanguageChoice() {
  const { language, setLanguage } = useUiLanguage();
  return (
    <Segmented<UiLanguage>
      label="语言 / Language"
      value={language}
      options={[
        { value: "zh-CN", label: "简体中文" },
        { value: "en", label: "English" },
      ]}
      onChange={(next) => void move("look", () => setLanguage(next))}
    />
  );
}

export function LookPage() {
  const { t } = useUiLanguage();
  const hidden = useStore(selectHiddenActive);
  const { experimentalLooks, uiStyle } = useStore(selectSettings);
  return (
    <>
      <Section
        className="mode-lever"
        title={t("模式", "Mode")}
        about={t("只是少显示一些。数据、回复和费用在三种模式里都一样。", "It only hides things. Your data, the replies and the costs are the same in all three.")}
      >
        <ModeChoice />
        {hidden.length > 0 && (
          <p className="settings-hidden">
            {t("看不见，但仍然开着：", "Hidden, but still on: ")}
            <strong>{hidden.join(t("、", ", "))}</strong>
          </p>
        )}
      </Section>
      <Section title={t("外观", "Look")}>
        <LookChoice />
        <ExperimentalMode />
        {experimentalLooks && <NeedsTable />}
        {experimentalLooks && <EnergySaving />}
        {(experimentalLooks || isLit(uiStyle)) && <RealThings />}
        {isPolished(uiStyle) && <Mirroring />}
      </Section>
      <Section title={t("语言", "Language")}>
        <LanguageChoice />
      </Section>
    </>
  );
}
