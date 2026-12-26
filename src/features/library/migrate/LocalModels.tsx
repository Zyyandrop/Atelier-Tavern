import { useState } from "react";
import { Check, Copy, ExternalLink, Plug } from "lucide-react";
import { makeId } from "../../../db/database";
import { LOCAL_OPEN_SOURCE_MODELS, PROVIDER_TEMPLATES } from "../../../engine/provider-catalog";
import { saveApiPreset } from "../../../state/data";
import { getState, notify } from "../../../state/store";
import type { ApiPreset } from "../../../types/models";
import { Button, IconButton, Tag, tr, useUiLanguage } from "../../../ui";

/** The connection to an Ollama on this computer. Made once, then found again. */
async function connectOllama(): Promise<string | undefined> {
  const found = getState().apiPresets.find((p) => p.providerId === "ollama_local" || p.baseUrl.includes("11434"));
  if (found) return found.id;
  const template = PROVIDER_TEMPLATES.find((p) => p.id === "ollama_local");
  if (!template) return undefined;
  const preset: ApiPreset = {
    id: makeId("api_ollama"),
    name: template.name,
    shortLabel: template.defaultShortLabel,
    note: template.desc,
    providerId: template.id,
    protocol: template.protocol,
    baseUrl: template.baseUrl,
    billingUrl: template.billingUrl,
    apiKey: "",
    model: template.defaultModel,
    temperature: 0.75,
    topP: 0.9,
    maxTokens: 8192,
    openRouterPureLock: false,
    openRouterProviders: [],
    enablePromptCaching: false,
    cacheTtl: "5m",
    thinkingEffort: "off",
    allowEnglishThinking: false,
    updatedAt: Date.now(),
  };
  await saveApiPreset(preset);
  return preset.id;
}

function Command({ text }: { text: string }) {
  const { t } = useUiLanguage();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify(tr("没能复制，请长按命令手动选取。", "Could not copy. Select the command by hand."));
    }
  };
  return (
    <span className="local-command">
      <code className="mono">{text}</code>
      <IconButton size="small" label={copied ? t("已复制", "Copied") : t("复制命令", "Copy the command")} onClick={() => void copy()}>
        {copied ? <Check /> : <Copy />}
      </IconButton>
    </span>
  );
}

const Outside = ({ href, children }: { href: string; children: string }) => (
  <a className="outside-link" href={href} target="_blank" rel="noopener noreferrer">
    {children}<ExternalLink aria-hidden />
  </a>
);

/** How to sort a card with a free model on one's own computer. */
export function LocalModels({ onConnected }: { onConnected: (presetId: string) => void }) {
  const { t } = useUiLanguage();
  const connect = async () => {
    const id = await connectOllama();
    if (!id) return;
    onConnected(id);
    notify(tr("已接上本机的 Ollama（127.0.0.1:11434）。", "Connected to Ollama on this computer (127.0.0.1:11434)."));
  };
  return (
    <div className="local-models">
      <ol className="local-steps">
        <li>
          {t("装一个运行模型的程序：", "Install a program that runs models: ")}
          <Outside href="https://ollama.com/download">Ollama</Outside>{t(" 或 ", " or ")}
          <Outside href="https://lmstudio.ai/">LM Studio</Outside>
        </li>
        <li>
          {t("在终端里下载一个模型：", "Download a model in a terminal:")}
          <ul className="local-list">
            {LOCAL_OPEN_SOURCE_MODELS.map((m) => (
              <li key={m.id} className="local-model">
                <p className="local-name">{m.name}{m.recommended && <Tag tone="accent">{t("推荐", "Good choice")}</Tag>}</p>
                <p className="field-help">{m.desc}</p>
                <p className="field-help">{m.sizeHint} · {m.vramHint} · <Outside href={m.ggufUrl}>GGUF</Outside></p>
                <Command text={m.ollamaCommand} />
              </li>
            ))}
          </ul>
        </li>
        <li>
          {t("回到这里，接上它：", "Come back and connect it:")}
          <Button size="small" icon={<Plug />} onClick={() => void connect()}>{t("接上 Ollama", "Connect Ollama")}</Button>
        </li>
      </ol>
      <p className="field-help">
        {t("用手机时，到「设置 → 接口」把地址改成电脑的，例如 ", "On a phone, change the address under Settings to that of the computer, such as ")}
        <code className="mono">http://192.168.1.5:11434/v1</code>
      </p>
    </div>
  );
}
