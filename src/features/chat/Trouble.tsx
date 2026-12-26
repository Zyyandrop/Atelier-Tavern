import { X } from "lucide-react";
import { useMode } from "../../modes/features";
import { requestReply, retryLast, retryWithoutNodeLock } from "../../state/generation";
import { openDialog, openSettings } from "../../state/navigation";
import { selectApiPreset } from "../../state/selectors";
import { setState, useStore, type GenerationError } from "../../state/store";
import { Button, Disclosure, IconButton, tr, useUiLanguage } from "../../ui";
import { selectMissing } from "./room";

/** What went wrong, in plain words, and which of the ways out comes first. */
function explain({ message }: GenerationError): { text: string; first: "retry" | "settings" | "model" } {
  const has = (pattern: RegExp) => pattern.test(message);
  if (has(/\b401\b|\b403\b.*key|unauthori[sz]ed|invalid.{0,12}key|API Key/i)) {
    return { first: "settings", text: tr("接口不认这个 Key。请到设置里检查一下，重新粘贴一次。", "The provider doesn't accept the API key. Check it in the settings.") };
  }
  if (has(/\b402\b|insufficient|credit|quota|余额|欠费/i)) {
    return { first: "settings", text: tr("账户余额或额度不够了。充值后再试，或换一个连接。", "The account is out of credit. Top it up, or use another connection.") };
  }
  if (has(/\b429\b|rate.?limit|too many/i)) {
    return { first: "retry", text: tr("请求太频繁，或这个模型正忙。等一会儿再试，或换个模型。", "Too many requests, or the model is busy. Wait a moment, or use another model.") };
  }
  if (has(/\b404\b|no endpoints|not found|does not exist/i)) {
    return { first: "model", text: tr("接口上找不到这个模型。换一个模型再试。", "The provider doesn't have this model. Choose another one.") };
  }
  if (has(/context.{0,16}(length|window)|too long|maximum.{0,20}tokens/i)) {
    return { first: "model", text: tr("内容太长，超过了模型的上限。换个能读更多字的模型，或把旧剧情归档到记忆里。", "The chat is too long for this model. Use one that reads more, or archive older parts to memory.") };
  }
  if (has(/\b5\d\d\b|overloaded|unavailable/i)) {
    return { first: "retry", text: tr("对方服务器出了问题，不是你的设置。过一会儿再试。", "The provider has a problem, not you. Try again in a while.") };
  }
  if (has(/fetch|network|timeout|超时|网络|ECONN|socket/i)) {
    return { first: "retry", text: tr("没有连上。检查一下网络再试。", "No connection. Check the network and try again.") };
  }
  return { first: "retry", text: message };
}

/** Stands at the end of the thread until it is dealt with. */
export function Trouble({ error }: { error: GenerationError }) {
  const { t } = useUiLanguage();
  const mode = useMode();
  const locked = useStore((s) => Boolean(selectApiPreset(s)?.openRouterPureLock));
  const { text, first } = explain(error);
  const kind = (way: typeof first) => (way === first ? "primary" : "quiet");
  const ways = {
    retry: <Button key="r" size="small" kind={kind("retry")} onClick={() => void retryLast()}>{t("重试", "Try again")}</Button>,
    model: <Button key="m" size="small" kind={kind("model")} onClick={() => openDialog("models")}>{t("换个模型", "Another model")}</Button>,
    settings: <Button key="s" size="small" kind={kind("settings")} onClick={() => void openSettings("api")}>{t("检查连接", "Check the connection")}</Button>,
  };
  return (
    <section className="trouble" role="alert">
      <header className="trouble-head">
        <h3>{error.kind === "draft" ? t("没能替你写出来", "Your line could not be written") : t("这次没有写出来", "The reply did not come")}</h3>
        <IconButton size="small" label={t("关掉提示", "Dismiss")} onClick={() => setState({ generationError: null })}><X /></IconButton>
      </header>
      <p className="trouble-text">{text}</p>
      <div className="trouble-ways">
        {[ways[first], ...(["retry", "model", "settings"] as const).filter((way) => way !== first).map((way) => ways[way])]}
        {locked && (
          <Button size="small" onClick={() => void retryWithoutNodeLock()}>{t("解除节点锁再试", "Try without the provider lock")}</Button>
        )}
      </div>
      {(text !== error.message || mode !== "simple") && (
        <Disclosure className="turn-extra" title={t("错误原文", "The error itself")} meta={error.time}>
          <p className="mono trouble-raw">{error.model}{"\n"}{error.message}</p>
        </Disclosure>
      )}
    </section>
  );
}

/** The player's line stands without an answer: after a restart, or when a reply was deleted. */
export function Unanswered({ speakerId, name }: { speakerId?: string; name: string }) {
  const { t } = useUiLanguage();
  if (useStore(selectMissing)) return null;
  return (
    <p className="unanswered">
      <span>{t("还没有回复。", "No answer yet.")}</span>
      <Button size="small" onClick={() => void requestReply({ speakerId })}>{t(`请${name}回答`, `Let ${name} answer`)}</Button>
    </p>
  );
}
