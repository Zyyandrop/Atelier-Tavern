import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight, Check, Copy, Ellipsis, Pencil, Plus, Trash2 } from "lucide-react";
import { presetNeedsApiKey } from "../../engine/provider-catalog";
import { useFeature } from "../../modes/features";
import { deleteApiPreset, patchApiPresetById, saveApiPreset, selectApiPresetId } from "../../state/data";
import { selectApiPreset } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { ApiPreset } from "../../types/models";
import {
  Button, confirmDelete, cx, Field, List, MenuButton, Note, promptText, Row, Section, Segmented, TextInput, useSavedText, useUiLanguage,
} from "../../ui";
import { Balance, FlexField, ModelList, useReplyCost, WebField } from "../models";
import { ApiDetails } from "./ApiDetails";
import { ConnectionTest } from "./ConnectionTest";
import { KeyField } from "./KeyField";
import { ServiceSheet } from "./ServiceSheet";
import {
  addConnection, chooseService, copyConnection, existingConnectionFor, FIRST_SERVICES, listServices, modelName, needsAddress, serviceOf, type Service,
} from "./services";

const lacksKey = (preset: ApiPreset) => presetNeedsApiKey(preset) && !preset.apiKey.trim();

/** One of the three steps. What is done is one line; what is open shows how. */
function Step({ number, title, value, done, open, onOpen, children }: {
  number: number;
  title: string;
  value?: ReactNode;
  done: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  const { t } = useUiLanguage();
  return (
    <li className={cx("step", open && "is-open", done && "is-done")}>
      <span className="step-number" aria-hidden>{done ? <Check /> : number}</span>
      <div className="step-body">
        <div className="step-head">
          <h3 className="step-title">{title}</h3>
          {!open && <span className="step-value">{value}</span>}
          {done && (
            <Button kind="plain" size="small" aria-expanded={open} aria-label={`${open ? t("收起", "Close") : t("更改", "Change")}: ${title}`} onClick={() => onOpen(!open)}>
              {open ? t("收起", "Close") : t("更改", "Change")}
            </Button>
          )}
        </div>
        {open && <div className="step-content">{children}</div>}
      </div>
    </li>
  );
}

function Services({ current }: { current: Service | null }) {
  const { t } = useUiLanguage();
  const [all, setAll] = useState(false);
  const [pending, setPending] = useState<Service | null>(null);
  const known = listServices();
  const first = FIRST_SERVICES.map((id) => known.find((s) => s.id === id)).filter((s) => s !== undefined);
  const shown = current && !first.some((s) => s.id === current.id) ? [current, ...first] : first;
  const activeId = pending?.id ?? current?.id;
  const confirmSwitch = async (service: Service) => {
    setPending(null);
    await chooseService(service);
  };
  const existing = pending ? existingConnectionFor(pending) : undefined;
  return (
    <>
      <div role="radiogroup" aria-label={t("服务", "Service")} className="services">
        {shown.map((service) => (
          <label key={service.id} className={cx("service", service.id === activeId && "is-current")}>
            <input
              type="radio"
              name="service"
              className="radio"
              checked={service.id === activeId}
              onChange={() => setPending(service.id === current?.id ? null : service)}
            />
            <span className="service-text">
              <span className="service-name">{service.title}</span>
              <span className="field-help">{service.about}</span>
            </span>
          </label>
        ))}
      </div>
      {pending && (
        <Note
          action={
            <div style={{ display: "flex", gap: 8 }}>
              <Button size="small" onClick={() => setPending(null)}>{t("取消", "Cancel")}</Button>
              <Button size="small" kind="primary" onClick={() => void confirmSwitch(pending)}>
                {t("确定连接", "Confirm")}
              </Button>
            </div>
          }
        >
          {existing?.apiKey.trim()
            ? t(`切换到「${pending.title}」（已保留它的密钥，原连接也不会丢失）。`, `Switch to ${pending.title} (its saved key and your previous connection are both kept).`)
            : t(`确认切换到「${pending.title}」吗？原连接和密钥都会保留，可随时切回。`, `Switch to ${pending.title}? Your current connection and key will be kept.`)}
        </Note>
      )}
      <Button kind="plain" className="step-more" onClick={() => setAll(true)}>{t("别的服务", "Other services")}</Button>
      <ServiceSheet
        open={all}
        title={t("选一家服务", "Choose a service")}
        current={current?.id}
        onClose={() => setAll(false)}
        onChoose={(service) => void confirmSwitch(service)}
      />
    </>
  );
}

function AddressField({ preset, local }: { preset: ApiPreset; local: boolean }) {
  const { t } = useUiLanguage();
  const field = useSavedText(preset.baseUrl, (baseUrl) => void patchApiPresetById(preset.id, { baseUrl: baseUrl.trim() }));
  return (
    <Field
      label={t("地址", "Address")}
      help={
        local
          ? t("手机连电脑时，把 127.0.0.1 换成电脑的局域网地址。", "From a phone, put the address of the computer in your network instead of 127.0.0.1.")
          : t("服务的说明里有，多半以 /v1 结尾。", "The service tells you. It mostly ends in /v1.")
      }
    >
      <TextInput {...field} mono type="url" aria-label={t("地址", "Address")} placeholder="https://…/v1" spellCheck={false} />
    </Field>
  );
}

function Key({ preset, service }: { preset: ApiPreset; service: Service | null }) {
  const { t } = useUiLanguage();
  const local = service?.region === "local";
  const plans = service?.codingPlanUrl && service.standardUrl;
  return (
    <div className="step-fields">
      {needsAddress(service) && <AddressField key={preset.id} preset={preset} local={local} />}
      {plans && (
        <Segmented
          label={t("怎么付钱", "How you pay")}
          value={preset.baseUrl === service.standardUrl ? "standard" : "plan"}
          options={[
            { value: "plan", label: t("包月套餐", "Monthly plan") },
            { value: "standard", label: t("按用量", "By use") },
          ]}
          onChange={(way) => void patchApiPresetById(preset.id, { baseUrl: way === "plan" ? service.codingPlanUrl : service.standardUrl })}
        />
      )}
      {!local && (
        <KeyField
          key={`${preset.id}-key`}
          label={t("密钥", "Key")}
          value={preset.apiKey}
          onSave={(apiKey) => void patchApiPresetById(preset.id, { apiKey })}
          placeholder={service?.keyHint.split(/[（(或 ]/)[0] || "sk-…"}
        />
      )}
      <p className="field-help">
        {local
          ? t("先在电脑上装好并运行起来。", "Install it on the computer first, and let it run.")
          : t(
              "密钥像一把钥匙，用来证明是你在用。它只存在这台设备上，只发给你选的服务。",
              "The key shows the service that it is you. It stays on this device and goes to that service only."
            )}
      </p>
      {(service?.keyPage || service?.planPage) && (
        <div className="step-links">
          {service?.keyPage && (
            <a className="ext-link step-link" href={service.keyPage} target="_blank" rel="noopener noreferrer">
              {local ? t("下载 Ollama", "Get Ollama") : t(`去 ${service.title} 拿 API 密钥`, `Get a key from ${service.title}`)}
              <ArrowUpRight aria-hidden />
            </a>
          )}
          {service?.planPage && service.planPage !== service.keyPage && (
            <a className="ext-link step-link" href={service.planPage} target="_blank" rel="noopener noreferrer">
              {service.codingPlanUrl
                ? t(`${service.title} 包月 / Coding Plan`, `${service.title} plan / billing`)
                : t(`${service.title} 余额 / 充值`, `${service.title} billing / credits`)}
              <ArrowUpRight aria-hidden />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

const hidden = (key: string) => (key.length > 12 ? `${key.slice(0, 5)}…${key.slice(-4)}` : "••••••");

function Steps({ preset }: { preset: ApiPreset }) {
  const { t } = useUiLanguage();
  const service = serviceOf(preset);
  const cost = useReplyCost(preset);
  const local = service?.region === "local";
  const keyDone = !lacksKey(preset) && Boolean(preset.baseUrl.trim());
  // Whoever begins sees how to choose. Afterwards only what is missing is open.
  const [open, setOpen] = useState({ service: !keyDone, key: !keyDone, model: false });
  const set = (step: keyof typeof open) => (now: boolean) => setOpen((all) => ({ ...all, [step]: now }));
  const model = service?.models.find((m) => m.id === preset.model);
  return (
    <ol className="steps">
      <Step number={1} title={t("服务", "Service")} value={service?.title ?? preset.name} done open={open.service} onOpen={set("service")}>
        <Services current={service} />
      </Step>
      <Step
        number={2}
        title={local ? t("地址", "Address") : t("密钥", "Key")}
        value={local ? preset.baseUrl.replace(/^https?:\/\//, "") : <span className="mono">{hidden(preset.apiKey)}</span>}
        done={keyDone}
        open={open.key || !keyDone}
        onOpen={set("key")}
      >
        <Key preset={preset} service={service} />
      </Step>
      <Step
        number={3}
        title={t("模型", "Model")}
        value={[modelName(preset), model && cost(model)].filter(Boolean).join(" · ")}
        done={Boolean(preset.model.trim())}
        open={open.model || !preset.model.trim()}
        onOpen={set("model")}
      >
        <ModelList preset={preset} first={4} />
      </Step>
    </ol>
  );
}

/** Several connections: which one is in use, and what can be done with each. */
function Connections({ presets, current }: { presets: ApiPreset[]; current: ApiPreset }) {
  const { t } = useUiLanguage();
  const [adding, setAdding] = useState(false);
  const rename = async (preset: ApiPreset) => {
    const name = await promptText({
      title: t("给连接起个名字", "Name this connection"),
      confirm: t("保存", "Save"),
      input: { value: preset.name },
    });
    if (name?.trim()) await saveApiPreset({ ...preset, name: name.trim(), updatedAt: Date.now() });
  };
  const remove = async (preset: ApiPreset) => {
    const sure = await confirmDelete(
      t(`删除「${preset.name}」？`, `Delete “${preset.name}”?`),
      t("它的密钥也从这台设备上删掉。对话不受影响。", "Its key is deleted from this device too. Your chats stay.")
    );
    if (sure) await deleteApiPreset(preset.id);
  };
  return (
    <Section
      title={t("所有连接", "All connections")}
      about={presets.length > 1 ? t("点一下就换过去，上面显示的就是它。", "Tap one to use it. It is the one shown above.") : undefined}
      className="connections"
    >
      <List label={t("所有连接", "All connections")}>
        {presets.map((preset) => (
          <Row
            key={preset.id}
            className="connection"
            current={preset.id === current.id}
            title={preset.name}
            text={lacksKey(preset) ? t("还没有密钥", "No key yet") : [serviceOf(preset)?.title, modelName(preset)].filter((x, i) => x && (i || x !== preset.name)).join(" · ")}
            onClick={() => void selectApiPresetId(preset.id)}
            end={
              <MenuButton
                label={t(`「${preset.name}」的更多操作`, `More for “${preset.name}”`)}
                icon={<Ellipsis />}
                items={[
                  { label: t("改名", "Rename"), icon: <Pencil />, onSelect: () => void rename(preset) },
                  { label: t("复制一份", "Make a copy"), icon: <Copy />, onSelect: () => void copyConnection(preset) },
                  presets.length > 1 && { label: t("删除", "Delete"), icon: <Trash2 />, danger: true, separated: true, onSelect: () => void remove(preset) },
                ]}
              />
            }
          />
        ))}
      </List>
      <Button icon={<Plus />} className="connections-add" onClick={() => setAdding(true)}>{t("再加一个连接", "Add a connection")}</Button>
      <ServiceSheet
        open={adding}
        title={t("新的连接连到哪里", "Where should it connect to")}
        confirmLabel={t("添加并连接", "Add & connect")}
        onClose={() => setAdding(false)}
        onChoose={(service) => void addConnection(service)}
      />
    </Section>
  );
}

export function ApiPage() {
  const { t } = useUiLanguage();
  const preset = useStore(selectApiPreset);
  const presets = useStore((s) => s.apiPresets);
  const more = useFeature("model.reasoning");
  const details = useFeature("settings.customEndpoint");
  const started = useStore((s) => s.apiPresets.some((p) => !lacksKey(p)));
  // Only at the first look: the words must not vanish while the key is typed.
  const [novice, setNovice] = useState(!started);
  useEffect(() => setNovice(!started), [preset?.id]);
  if (!preset) return null;
  return (
    <>
      {novice && (
        <p className="settings-lead">
          {t(
            "故事由一家 AI 服务来写。选一家，把它给你的密钥贴进来，就能开始。费用由那家服务收，和这个应用无关。",
            "An AI service writes the story. Choose one, paste the key it gives you, and you can begin. You pay that service, never this app."
          )}
        </p>
      )}
      {/* Another connection begins with its own open steps. */}
      <Steps key={preset.id} preset={preset} />
      <ConnectionTest preset={preset} />
      {started && <Balance />}
      {(started || presets.length > 1) && <Connections presets={presets} current={preset} />}
      {more ? (
        <Section title={t("新对话默认", "For new chats")}>
          <div className="settings-switches">
            <WebField preset={preset} always />
            <FlexField preset={preset} />
          </div>
        </Section>
      ) : (
        <Section title={t("费用与档位", "Tier & cost")}>
          <div className="settings-switches">
            <FlexField preset={preset} />
          </div>
        </Section>
      )}
      {details && <ApiDetails key={`${preset.id}-details`} preset={preset} />}
    </>
  );
}
