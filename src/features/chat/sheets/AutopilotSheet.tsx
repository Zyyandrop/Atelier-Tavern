import { useEffect, useState } from "react";
import { convertUsd, currencySymbol, normalizeTokenUsage } from "../../../engine/billing";
import { AUTOPILOT_ROUND_LIMIT } from "../../../engine/autopilot";
import { useFeature } from "../../../modes/features";
import { saveAutopilot, setAutopilot } from "../../../state/autopilot";
import { saveStoryDirection } from "../../../state/sessions";
import { findLast, selectSession, selectSettings } from "../../../state/selectors";
import { errorText, notify, useStore } from "../../../state/store";
import { Button, Choices, Field, NumberInput, Sheet, Slider, TextArea, useFieldId, useUiLanguage } from "../../../ui";
import { MOVES } from "../Autopilot";
import { selectMoney, useRoom } from "../room";

/** How the autopilot goes on. Before it is on, this window says what it does and starts it. */
export function AutopilotSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, language } = useUiLanguage();
  const room = useRoom();
  const on = useStore((s) => s.autopilot.on);
  const session = useStore(selectSession);
  const { autopilot, displayCurrency, currencyRates, modelPriceTable } = useStore(selectSettings);
  const money = useStore(selectMoney);
  const more = useFeature("chat.autopilotOptions");
  const last = useStore((s) => findLast(s.messages, (m) => m.role === "assistant" && Boolean(m.swipes[m.activeSwipeIndex]?.usage)));
  const [prefs, setPrefs] = useState(autopilot);
  const savedDirection = session?.storyDirection ?? "";
  const [direction, setDirection] = useState(savedDirection);
  useEffect(() => {
    if (open) setDirection(savedDirection);
  }, [open, savedDirection]);
  const limitId = useFieldId();
  const dirId = useFieldId();
  const change = (patch: Partial<typeof prefs>) => setPrefs((now) => ({ ...now, ...patch }));

  const usage = last?.swipes[last.activeSwipeIndex].usage;
  const once = usage && normalizeTokenUsage(usage, { priceTable: modelPriceTable }).costUsd;
  // Writing the player's line is a request of its own, with nearly the same input.
  const run = once && once * prefs.maxRounds * (prefs.move === "write" ? 2 : 1);
  const rate = convertUsd(1, displayCurrency, currencyRates);
  const done = async () => {
    if (session && direction.trim() !== savedDirection) {
      try {
        await saveStoryDirection(direction);
      } catch (err) {
        return notify(errorText(err));
      }
    }
    // It counts only while one sees what it adds.
    if (!on) room.toEnd();
    void saveAutopilot(prefs).then(() => on || setAutopilot(true));
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("自动续写", "Autoplay")}
      footer={
        <>
          <Button onClick={onClose}>{t("取消", "Cancel")}</Button>
          <Button kind="primary" onClick={() => void done()}>{on ? t("保存", "Save") : t("开始", "Start")}</Button>
        </>
      }
    >
      <p className="sheet-text">
        {t(`你不开口，故事也会自己往下走。每写完一段，它会先倒数，再接着写；最多 ${prefs.maxRounds} 轮，随时可以停。`,
          `The story goes on although you say nothing. After every reply it counts down, then writes on: ${prefs.maxRounds} rounds at most, and you can stop it at any time.`)}
      </p>
      <Choices
        label={t("怎么往下写", "How to go on")}
        value={prefs.move}
        options={MOVES.map((m) => ({ value: m.id, label: m.name(), help: m.about() }))}
        onChange={(move) => change({ move })}
      />
      {session && (
        <div className="sheet-fields">
          <Field
            htmlFor={dirId}
            label={t("希望的接下来走向（可选）", "Desired story direction (optional)")}
            help={t("和「剧情与回复」里的走向同步。代写、续写和挑选项时，模型都会尽量往这个方向发展。", "Shared with Story and replies. Drafting, continuing, and picking choices all follow it.")}
          >
            <TextArea
              id={dirId}
              value={direction}
              onChange={setDirection}
              maxLength={4000}
              rows={2}
              maxRows={6}
              placeholder={t("例：让两人先一起躲进山洞，暂时别揭开真相", "Example: let them shelter in the cave together, don't reveal the truth yet")}
            />
          </Field>
        </div>
      )}
      {more && (
        <div className="sheet-fields">
          <Field label={t("最多写几轮", "Rounds at most")}>
            <Slider
              label={t("最多写几轮", "Rounds at most")} min={1} max={AUTOPILOT_ROUND_LIMIT} step={1} value={prefs.maxRounds}
              format={(n) => t(`${n} 轮`, String(n))} onChange={(maxRounds) => change({ maxRounds })}
            />
          </Field>
          <Field label={t("每轮之前等多久", "Wait before every round")}>
            <Slider
              label={t("每轮之前等多久", "Wait before every round")} min={2} max={60} step={1} value={Math.max(2, prefs.delaySeconds)}
              format={(n) => t(`${n} 秒`, `${n} s`)} onChange={(delaySeconds) => change({ delaySeconds })}
            />
          </Field>
          <Field
            htmlFor={limitId}
            label={t("一程最多花多少", "Spending limit for a run")}
            help={t("到了就停。留空则只看轮数。", "It stops there. Leave it empty to count rounds only.")}
          >
            <span className="money-field">
              <span className="figure" aria-hidden>{currencySymbol(displayCurrency)}</span>
              <NumberInput
                id={limitId} allowEmpty min={0} step={0.01} placeholder={t("不限", "None")}
                value={prefs.maxCostUsd ? Number((prefs.maxCostUsd * rate).toFixed(3)) : null}
                onChange={(value) => change({ maxCostUsd: value ? value / rate : 0 })}
              />
            </span>
          </Field>
        </div>
      )}
      <p className="field-help sheet-cost">
        {run
          ? t(`按上一条回复估算，写满 ${prefs.maxRounds.toLocaleString(language)} 轮大约 ${money(run)}。`,
              `Judging by the last reply, ${prefs.maxRounds} rounds cost about ${money(run)}.`)
          : t("每一轮都会请求模型，按你的连接计费。", "Every round is a request to the model, billed by your provider.")}
      </p>
    </Sheet>
  );
}
