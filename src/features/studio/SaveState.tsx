import { TriangleAlert } from "lucide-react";
import { Button, cx, useUiLanguage } from "../../ui";
import { retrySaving, saving } from "./edits";

/** Says that everything is saved by itself, and what to do when it could not be. */
export function SaveState() {
  const { t } = useUiLanguage();
  const { state, error } = saving.use();
  if (state === "failed") {
    return (
      <span className="studio-saving is-failed" role="alert">
        <TriangleAlert aria-hidden />
        <span title={error}>{t("没存上", "Not saved")}</span>
        <Button kind="plain" size="small" onClick={() => void retrySaving()}>{t("再存一次", "Try again")}</Button>
      </span>
    );
  }
  return (
    <span className={cx("studio-saving", state === "still" && "is-still")} role="status">
      {state === "busy" ? t("正在保存", "Saving") : state === "saved" ? t("已保存", "Saved") : t("自动保存", "Saves by itself")}
    </span>
  );
}
