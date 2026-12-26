import { useState } from "react";
import { patchApiPreset, patchSession, updateSettings } from "../../state/data";
import { isToolCallingOn, selectSession, selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { ApiPreset } from "../../types/models";
import { Button, Choices, Field, NumberInput, Segmented, Slider, Switch, Tag, TextInput, useUiLanguage } from "../../ui";
import { hiddenBlockOptions } from "./words";

export function SamplingField({ preset }: { preset: ApiPreset }) {
  const { t, language } = useUiLanguage();
  // Slides without writing; the value is kept when the finger lets go.
  const [draft, setDraft] = useState<number | null>(null);
  const keep = () => {
    if (draft !== null && draft !== preset.temperature) void patchApiPreset({ temperature: draft });
    setDraft(null);
  };
  return (
    <>
      <div onPointerUp={keep} onKeyUp={keep} onBlur={keep}>
        <Field label={t("温度", "Temperature")} help={t("越低越守规矩，越高越出人意料。常用 0.75–0.9。", "Lower is more predictable, higher more surprising. 0.75–0.9 is common.")}>
          <Slider
            label={t("温度", "Temperature")}
            min={0}
            max={2}
            step={0.05}
            value={draft ?? Math.min(2, Math.max(0, preset.temperature))}
            onChange={setDraft}
            format={(v) => v.toFixed(2)}
          />
        </Field>
      </div>
      <div className="models-pair">
        <Field label="Top P" help={t("一般不用改。", "Rarely needs a change.")}>
          <NumberInput
            aria-label="Top P"
            value={preset.topP}
            min={0}
            max={1}
            step={0.01}
            onChange={(topP) => topP !== null && void patchApiPreset({ topP })}
          />
        </Field>
        <Field label="Max tokens" help={t(`约 ${Math.round((preset.maxTokens * 0.62) / 100) * 100} 个汉字`, `about ${(Math.round((preset.maxTokens * 0.75) / 100) * 100).toLocaleString(language)} words`)}>
          <NumberInput
            aria-label="Max tokens"
            value={preset.maxTokens}
            min={256}
            max={65536}
            step={256}
            onChange={(maxTokens) => maxTokens !== null && void patchApiPreset({ maxTokens: Math.round(maxTokens) })}
          />
        </Field>
      </div>
    </>
  );
}

export function HiddenBlockField() {
  const { t } = useUiLanguage();
  const { hiddenBlockMode } = useStore(selectSettings);
  return (
    <Field label={t("隐藏块协议", "Hidden block protocol")}>
      <Choices
        label={t("隐藏块协议", "Hidden block protocol")}
        value={hiddenBlockMode}
        options={hiddenBlockOptions()}
        onChange={(mode) => void updateSettings({ hiddenBlockMode: mode })}
      />
    </Field>
  );
}

export function CacheField({ preset }: { preset: ApiPreset }) {
  const { t } = useUiLanguage();
  return (
    <>
      <Switch
        label={t("提示词缓存", "Prompt caching")}
        help={t("前面没变的部分按缓存价算，长故事能省很多。", "The part that did not change is billed at the cache price.")}
        checked={preset.enablePromptCaching}
        onChange={(enablePromptCaching) => void patchApiPreset({ enablePromptCaching })}
      />
      {preset.enablePromptCaching && (
        <div className="models-sub">
          <Field
            label={t("保留多久", "Kept for")}
            help={
              preset.cacheTtl === "1h"
                ? t("隔很久才回一句时合适。只有 Anthropic 和部分节点支持。", "For slow chats. Only Anthropic and some providers support it.")
                : t("最省，所有节点都支持。", "Cheapest, and every provider supports it.")
            }
          >
            <Segmented
              label={t("保留多久", "Kept for")}
              value={preset.cacheTtl}
              options={[
                { value: "5m", label: t("5 分钟", "5 minutes") },
                { value: "1h", label: t("1 小时", "1 hour") },
              ]}
              onChange={(cacheTtl) => void patchApiPreset({ cacheTtl })}
            />
          </Field>
        </div>
      )}
    </>
  );
}

const canCallTools = ({ protocol }: ApiPreset) => protocol === "openrouter" || protocol === "openai";

/** The engine takes either of the two for a yes, so both have to say the same. */
async function setToolsForAll(on: boolean): Promise<void> {
  await updateSettings({ toolCallingEnabled: on });
  await patchApiPreset({ enableToolCalling: on });
}

/** For the open chat, if there is one and `always` isn't asked. Otherwise for every new chat. */
export function ToolsField({ preset, always }: { preset: ApiPreset; always?: boolean }) {
  const { t } = useUiLanguage();
  const open = useStore(selectSession);
  const session = always ? null : open;
  const settings = useStore(selectSettings);
  const able = canCallTools(preset);
  return (
    <Switch
      label={t("工具调用", "Tools")}
      help={
        able
          ? t("地点、路线、天气、日期、骰子、查世界书、搜索。", "Places, routes, weather, date, dice, lorebook, search. ") +
            (session ? t("只管现在这段对话。", "For this chat only.") : t("新对话默认打开。", "On for new chats."))
          : t("要 OpenAI 兼容的连接。Claude 和 Gemini 直连用自己的联网搜索。", "Needs an OpenAI-compatible connection. Claude and Gemini use their own web search.")
      }
      disabled={!able}
      checked={isToolCallingOn(session, preset, settings)}
      onChange={(on) =>
        void (session ? patchSession(session.id, { toolCallingEnabled: on }) : setToolsForAll(on))
      }
    />
  );
}

/** OpenRouter passes a request on to one of several hosts. This says to which. */
export function NodeLockField({ preset }: { preset: ApiPreset }) {
  const { t } = useUiLanguage();
  const [name, setName] = useState("");
  if (preset.protocol !== "openrouter") return null;
  const hosts = preset.openRouterProviders;
  const add = () => {
    const host = name.trim();
    setName("");
    if (host && !hosts.includes(host)) void patchApiPreset({ openRouterProviders: [...hosts, host] });
  };
  return (
    <>
      <Switch
        label={t("节点锁", "Provider lock")}
        help={t("只用下面这几家机房，不行就报错，不换别家。", "Only these hosts. If they fail, the request fails.")}
        checked={preset.openRouterPureLock}
        onChange={(openRouterPureLock) => void patchApiPreset({ openRouterPureLock })}
      />
      {preset.openRouterPureLock && (
        <div className="models-sub">
          {hosts.length > 0 && (
            <div className="models-tags">
              {hosts.map((host) => (
                <Tag key={host} onRemove={() => void patchApiPreset({ openRouterProviders: hosts.filter((h) => h !== host) })}>
                  {host}
                </Tag>
              ))}
            </div>
          )}
          {!hosts.length && (
            <p className="field-error">{t("一家都没有，锁不会起作用。", "No host yet, so the lock has no effect.")}</p>
          )}
          <div className="models-add">
            <TextInput
              value={name}
              onChange={setName}
              aria-label={t("机房的名字", "Name of a host")}
              placeholder={t("例如 Anthropic 或 Azure", "For example Anthropic or Azure")}
              onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && add()}
            />
            <Button disabled={!name.trim()} onClick={add}>{t("加上", "Add")}</Button>
          </div>
        </div>
      )}
    </>
  );
}
