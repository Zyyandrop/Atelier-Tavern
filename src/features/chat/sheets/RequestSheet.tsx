import { Copy } from "lucide-react";
import { sentRequest } from "../../../state/generation";
import { openWorkbench } from "../../../state/navigation";
import { useStore } from "../../../state/store";
import { Button, Disclosure, Empty, Sheet, useUiLanguage } from "../../../ui";
import { copyText, dateTime } from "../room";

/** What was sent to the model for a reply, part by part. For developers. */
export function RequestSheet({ open, onClose, id }: { open: boolean; onClose: () => void; id: string }) {
  const { t, language } = useUiLanguage();
  const message = useStore((s) => s.messages.find((m) => m.id === id));
  const swipe = message?.swipes[message.activeSwipeIndex];
  const sent = swipe && sentRequest(swipe.id);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("这轮发出的请求", "The request")}
      size="large"
      footer={
        sent ? (
          <Button icon={<Copy />} onClick={() => void copyText(JSON.stringify(sent.prompt.providerPayloadPreview, null, 2))}>
            {t("复制为 JSON", "Copy as JSON")}
          </Button>
        ) : undefined
      }
    >
      {sent ? (
        <>
          <p className="sheet-text figure">
            {sent.model} · {dateTime(sent.sentAt)} · {t(`约 ${sent.prompt.estimatedTokens.toLocaleString(language)} token`, `about ${sent.prompt.estimatedTokens.toLocaleString(language)} tokens`)}
          </p>
          {sent.prompt.messages.map((part, i) => (
            <Disclosure
              key={i}
              title={<><span className="request-role mono">{part.role}</span> {part.sourceLabel ?? part.content.slice(0, 40)}</>}
              meta={part.content.length.toLocaleString(language)}
            >
              <pre className="mono request-text">{part.content}</pre>
            </Disclosure>
          ))}
        </>
      ) : (
        <Empty
          title={t("这一条的请求没有留下来", "This request was not kept")}
          text={t("只保留打开应用以来最近 12 次回复的请求。接下来会发什么，可以在工作台的「上下文」里看。",
            "Only those of the last 12 replies since the app opened are kept. What is sent next is in the workbench, under Context.")}
        >
          <Button onClick={() => {
            onClose();
            openWorkbench("context");
          }}>
            {t("打开上下文", "Open the context")}
          </Button>
        </Empty>
      )}
    </Sheet>
  );
}
