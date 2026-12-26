import { notify } from "../../../state/store";
import { tr } from "../../../ui";

export const copyText = (text: string): Promise<void> =>
  navigator.clipboard.writeText(text).then(
    () => notify(tr("已复制。", "Copied.")),
    () => notify(tr("系统不让复制，请手动选中文字。", "The system refused to copy. Select the text by hand."))
  );
