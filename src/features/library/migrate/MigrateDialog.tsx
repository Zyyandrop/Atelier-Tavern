import { ArrowLeft, Play, Square, WandSparkles } from "lucide-react";
import { useFeature } from "../../../modes/features";
import { closeDialog } from "../../../state/navigation";
import { useStore } from "../../../state/store";
import { Button, Sheet, useUiLanguage } from "../../../ui";
import { ResultStep, RunStep, TextStep } from "./Steps";
import { useMigration } from "./useMigration";

/** Brings a card over from FurryBar: paste, sort, look, keep. */
export function MigrateDialog() {
  const { t } = useUiLanguage();
  const open = useStore((s) => s.dialog === "migrate");
  const mayEdit = useFeature("studio.edit");
  const m = useMigration();
  const step = m.run ? "run" : m.draft ? "result" : "text";
  return (
    <Sheet
      open={open}
      onClose={closeDialog}
      title={step === "result" ? t("看看分得对不对", "Check the parts") : t("从 FurryBar 搬过来", "Bring a card from FurryBar")}
      className="migrate-sheet"
      footer={
        step === "run" ? (
          <Button icon={<Square />} onClick={m.stop}>{t("停下", "Stop")}</Button>
        ) : step === "result" ? (
          <>
            {mayEdit && <Button onClick={() => void m.keep(false)}>{t("放进来再改改", "Keep and edit")}</Button>}
            <Button kind="primary" icon={<Play />} onClick={() => void m.keep(true)}>{t("放进来，开始聊", "Keep and chat")}</Button>
          </>
        ) : (
          <Button kind="primary" icon={<WandSparkles />} disabled={!m.text.trim()} onClick={() => void m.start()}>
            {t("开始整理", "Sort it")}
          </Button>
        )
      }
    >
      {step === "result" && (
        <Button kind="plain" size="small" className="migrate-back" icon={<ArrowLeft />} onClick={m.backToText}>{t("回去改原文", "Back to the text")}</Button>
      )}
      <div key={step} className="migrate-step">
        {step === "run" ? <RunStep m={m} /> : step === "result" ? <ResultStep m={m} /> : <TextStep m={m} />}
      </div>
    </Sheet>
  );
}
