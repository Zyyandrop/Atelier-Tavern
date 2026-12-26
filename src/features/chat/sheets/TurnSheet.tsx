import { useMode } from "../../../modes/features";
import { useAssetUrl } from "../../../hooks/useAssetUrl";
import { openWorkbench } from "../../../state/navigation";
import { selectCard, selectCardMap, selectPersona, selectSession } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import { Button, Sheet, useUiLanguage } from "../../../ui";
import { dateTime } from "../room";

/** Who said it, when, and which version it is. */
export function TurnSheet({ open, onClose, id }: { open: boolean; onClose: () => void; id: string }) {
  const { t, language } = useUiLanguage();
  const mode = useMode();
  const message = useStore((s) => s.messages.find((m) => m.id === id));
  const session = useStore(selectSession);
  const main = useStore(selectCard);
  const cards = useStore(selectCardMap);
  const persona = useStore(selectPersona);
  const player = message?.role === "user";
  const card = player ? null : ((message?.speakerCardId && cards.get(message.speakerCardId)) || main);
  const face = useAssetUrl(card?.avatarAssetId);
  if (!message) return null;
  const swipe = message.swipes[message.activeSwipeIndex] ?? message.swipes[0];
  const name = message.speakerName || (player ? persona?.name : card?.name) || t("旅人", "Traveler");
  const about = player ? persona?.description : card?.tagline;
  const facts: Array<[string, string] | false> = [
    [t("时间", "Time"), dateTime(message.createdAt)],
    [t("第几条", "Message"), `${message.seq + 1}`],
    [t("字数", "Length"), swipe.content.length.toLocaleString(language)],
    message.swipes.length > 1 && [t("版本", "Version"), `${message.activeSwipeIndex + 1} / ${message.swipes.length}`],
    Boolean(session?.branchLabel) && [t("分支", "Branch"), session!.branchLabel!],
    mode === "dev" && Boolean(swipe.routedModel) && [t("模型", "Model"), swipe.routedModel!],
  ];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={name}
      size="small"
      footer={
        (player || card) && (
          <Button onClick={() => {
            onClose();
            openWorkbench(player ? "persona" : "card");
          }}>
            {player ? t("改我的身份", "Change who I am") : t("打开这张卡", "Open the card")}
          </Button>
        )
      }
    >
      {face && <img className="turn-face" src={face} alt={name} />}
      {about && <p className="sheet-text">{about}</p>}
      <dl className="facts">
        {facts.map((row) => row && <div key={row[0]}><dt>{row[0]}</dt><dd className="figure">{row[1]}</dd></div>)}
      </dl>
    </Sheet>
  );
}
