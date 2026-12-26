import { useEffect, useState } from "react";
import { presetNeedsApiKey } from "../../engine/provider-catalog";
import { useFeature } from "../../modes/features";
import { selectApiPresetId } from "../../state/data";
import { closeDialog, openSettings } from "../../state/navigation";
import { selectApiPreset, selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { ApiPreset } from "../../types/models";
import { Button, Note, Select, Sheet, TabPanel, Tabs, useMedia, useUiLanguage } from "../../ui";
import { Balance } from "./Balance";
import { CacheField, HiddenBlockField, NodeLockField, SamplingField, ToolsField } from "./ExpertFields";
import { ModelFacts, ModelList } from "./ModelList";
import { askedPart, forgetAskedPart, useModelsOpen, type ModelsPart } from "./open";
import { FlexField, LengthField, StyleField, ThinkingField, WebField } from "./ReplyFields";
import { ChoicesField, MemoryField, PacingField, RoutingField } from "./StoryFields";
import "./models.css";

export { Balance } from "./Balance";
export { useReplyCost } from "./cost";
export { CacheField, NodeLockField, ToolsField } from "./ExpertFields";
export { ModelList } from "./ModelList";
export { openModels, type ModelsPart } from "./open";
export { FlexField, LengthField, ThinkingField, WebField } from "./ReplyFields";
export { lengthOf, memoryLabel, pacingOptions, styleOf } from "./words";

const BESIDE = "(min-width: 860px)";

function ModelPart({ preset, first }: { preset: ApiPreset; first: number }) {
  const { t } = useUiLanguage();
  const routing = useFeature("model.routing");
  const { smartRoutingEnabled } = useStore(selectSettings);
  return (
    <div className="models-model">
      {smartRoutingEnabled && (
        <Note>{t("智能分流开着，下面选的只作备用。", "Smart routing is on and picks a model each turn. The one below is the fallback.")}</Note>
      )}
      {/* A new connection starts with its own search and its own answer from the service. */}
      <ModelList key={preset.id} preset={preset} first={first} />
      {routing && <ModelFacts preset={preset} />}
      {routing && <RoutingField />}
    </div>
  );
}

function ReplyPart({ preset }: { preset: ApiPreset }) {
  return (
    <>
      <LengthField preset={preset} />
      <StyleField preset={preset} />
      <ThinkingField preset={preset} />
      <FlexField preset={preset} />
      <WebField preset={preset} />
    </>
  );
}

function StoryPart() {
  return (
    <>
      <MemoryField />
      <ChoicesField />
      <PacingField />
    </>
  );
}

function ParamsPart({ preset }: { preset: ApiPreset }) {
  return (
    <>
      <SamplingField preset={preset} />
      <CacheField preset={preset} />
      <NodeLockField preset={preset} />
      <ToolsField preset={preset} />
      <HiddenBlockField />
    </>
  );
}

function AllParts({ preset, open }: { preset: ApiPreset; open: boolean }) {
  const { t } = useUiLanguage();
  const params = useFeature("model.sampling");
  const beside = useMedia(BESIDE);
  const [part, setPart] = useState<ModelsPart>("model");
  useEffect(() => {
    if (open) setPart(askedPart());
    else forgetAskedPart();
  }, [open]);

  const shown = beside && part === "model" ? "reply" : part;
  const tabs = [
    !beside && { id: "model" as const, label: t("模型", "Model") },
    { id: "reply" as const, label: t("回复", "Replies") },
    { id: "story" as const, label: t("故事", "Story") },
    params && { id: "params" as const, label: t("参数", "Parameters") },
  ].filter((tab) => tab !== false);
  return (
    <div className="models-parts">
      {beside && <div className="models-side"><ModelPart preset={preset} first={6} /></div>}
      <div className="models-rest">
        <Tabs label={t("设置", "Settings")} value={shown} tabs={tabs} onChange={setPart} />
        <TabPanel id={shown} className="models-panel">
          {shown === "model" && <ModelPart preset={preset} first={6} />}
          {shown === "reply" && <ReplyPart preset={preset} />}
          {shown === "story" && <StoryPart />}
          {shown === "params" && <ParamsPart preset={preset} />}
        </TabPanel>
      </div>
    </div>
  );
}

/** Which model writes, and how: opened from the chat, so it is short. */
export function ModelsSheet() {
  const { t } = useUiLanguage();
  const open = useModelsOpen();
  const preset = useStore(selectApiPreset);
  const presets = useStore((s) => s.apiPresets);
  const more = useFeature("model.reasoning");
  if (!preset) return null;
  const noKey = presetNeedsApiKey(preset) && !preset.apiKey.trim();
  return (
    <Sheet
      open={open}
      onClose={closeDialog}
      title={more ? t("模型与回复", "Model and replies") : t("模型", "Model")}
      size={more ? "large" : "normal"}
      className="models-sheet"
      footer={
        <>
          <Button onClick={() => void openSettings("api")}>{t("连接设置", "Connection")}</Button>
          <Button kind="primary" onClick={closeDialog}>{t("完成", "Done")}</Button>
        </>
      }
    >
      <div className="models-head">
        {presets.length > 1 ? (
          <Select
            className="models-connection"
            label={t("连接", "Connection")}
            value={preset.id}
            options={presets.map((p) => ({
              value: p.id,
              label: p.name + (presetNeedsApiKey(p) && !p.apiKey.trim() ? t("（还没有密钥）", " (no key yet)") : ""),
            }))}
            onChange={(id) => void selectApiPresetId(id)}
          />
        ) : (
          <p className="models-connection models-connection-one">{t("连接：", "Connection: ") + preset.name}</p>
        )}
        <Balance />
      </div>
      {noKey && (
        <Note tone="warn" action={<Button size="small" onClick={() => void openSettings("api")}>{t("去填", "Add it")}</Button>}>
          {t("这个连接还没有密钥，暂时不能回复。", "This connection has no key yet, so it can't reply.")}
        </Note>
      )}
      {more ? (
        <AllParts preset={preset} open={open} />
      ) : (
        <div className="models-simple">
          <ModelPart preset={preset} first={4} />
          <LengthField preset={preset} />
        </div>
      )}
    </Sheet>
  );
}
