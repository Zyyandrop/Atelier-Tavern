import { useMemo, useState } from "react";
import { Copy, Download } from "lucide-react";
import { saveFileOnDevice } from "../../../engine/platform-http";
import { errorText, notify } from "../../../state/store";
import { Button, Sheet, tr, useUiLanguage } from "../../../ui";
import { copyText } from "./copy";
import { count } from "./model";

/** More than this at once makes a phone stumble. */
const SHOWN = 40_000;

export interface JsonSpec {
  title: string;
  /** Without the ending */
  file: string;
  value: unknown;
}

/** Opens a value as JSON: to read, copy or keep as a file. */
export function useJsonSheet() {
  const [asked, setAsked] = useState<{ open: boolean; spec: JsonSpec } | null>(null);
  return {
    show: (spec: JsonSpec) => setAsked({ open: true, spec }),
    sheet: asked && <JsonSheet {...asked.spec} open={asked.open} onClose={() => setAsked({ ...asked, open: false })} />,
  };
}

function JsonSheet({ title, file, value, open, onClose }: JsonSpec & { open: boolean; onClose: () => void }) {
  const { t } = useUiLanguage();
  const text = useMemo(() => JSON.stringify(value, null, 2), [value]);
  const [all, setAll] = useState(false);
  const save = () =>
    saveFileOnDevice(new Blob([text], { type: "application/json" }), `${file}.json`).then(
      ({ savedPath }) => notify(tr(`已保存 ${savedPath}`, `Saved ${savedPath}`)),
      (err: unknown) => notify(errorText(err))
    );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      size="large"
      footer={
        <>
          <Button icon={<Download />} onClick={() => void save()}>{t("存成文件", "Save as a file")}</Button>
          <Button kind="primary" icon={<Copy />} onClick={() => void copyText(text)}>{t("复制", "Copy")}</Button>
        </>
      }
    >
      <pre className="bench-json">{all ? text : text.slice(0, SHOWN)}</pre>
      {!all && text.length > SHOWN && (
        <Button size="small" kind="plain" className="bench-more" onClick={() => setAll(true)}>
          {t(`再显示 ${count(text.length - SHOWN)} 字`, `Show ${count(text.length - SHOWN)} more characters`)}
        </Button>
      )}
    </Sheet>
  );
}
