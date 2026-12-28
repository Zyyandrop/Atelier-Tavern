import { patchApiPresetById } from "../../state/data";
import type { ApiPreset } from "../../types/models";
import { Field, List, Section, Select, TextInput, useFieldId, useSavedText, useUiLanguage } from "../../ui";
import { CacheField, NodeLockField, openModels, ToolsField } from "../models";
import { LinkRow } from "./LinkRow";
import { PROTOCOLS, protocolPatch } from "./services";

function TextField({ label, help, value, onSave, placeholder }: {
  label: string;
  help?: string;
  value: string;
  onSave: (value: string) => void;
  placeholder?: string;
}) {
  const id = useFieldId();
  const field = useSavedText(value, (text) => onSave(text.trim()));
  return (
    <Field label={label} help={help} htmlFor={id}>
      <TextInput id={id} {...field} mono spellCheck={false} autoCapitalize="off" placeholder={placeholder} />
    </Field>
  );
}

/** Every value of the connection, for those who know what they are. */
export function ApiDetails({ preset }: { preset: ApiPreset }) {
  const { t } = useUiLanguage();
  const id = useFieldId();
  const patch = (next: Partial<ApiPreset>) => void patchApiPresetById(preset.id, next);
  return (
    <Section title={t("这个连接的细节", "Details of this connection")} className="api-details">
      <div className="settings-fields">
        <Field
          label={t("协议", "Protocol")}
          htmlFor={id}
          help={t("换协议时，地址和模型也换成它的默认值。", "Changing it also sets the address and the model to its defaults.")}
        >
          <Select
            id={id}
            value={preset.protocol}
            options={PROTOCOLS.map(({ value, label }) => ({ value, label }))}
            onChange={(protocol) => patch(protocolPatch(protocol))}
          />
        </Field>
        <TextField label={t("地址", "Base URL")} value={preset.baseUrl} onSave={(baseUrl) => patch({ baseUrl })} placeholder="https://…/v1" />
        <TextField
          label={t("模型 ID", "Model ID")}
          value={preset.model}
          onSave={(model) => patch({ model, shortLabel: undefined })}
        />
        <TextField
          label={t("充值页", "Billing page")}
          help={t("空着时用这家服务自己的。", "Empty: the one of the service.")}
          value={preset.billingUrl ?? ""}
          onSave={(billingUrl) => patch({ billingUrl })}
          placeholder="https://…"
        />
      </div>
      <div className="settings-switches">
        <CacheField preset={preset} />
        <NodeLockField preset={preset} />
        <ToolsField preset={preset} always />
      </div>
      <List>
        <LinkRow
          title={t("温度、长度、思考", "Temperature, length, thinking")}
          text={`${preset.temperature} · ${preset.topP} · ${preset.maxTokens} tokens`}
          onClick={() => openModels("params")}
        />
      </List>
    </Section>
  );
}
