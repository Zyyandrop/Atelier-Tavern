import { useState } from "react";
import { Download } from "lucide-react";
import { exportCard, type ExportFormat } from "../../state/library";
import { selectCardMap } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { CardExportProtectionOptions } from "../../types/models";
import { Button, Checkbox, Choices, Note, Section, Segmented, Sheet, useUiLanguage } from "../../ui";
import { setList, useLast, useList } from "./view";

type Guards = Required<Omit<CardExportProtectionOptions, "level">>;

/** Saves a card as a file, open to everyone or protected. */
export function ExportSheet() {
  const { t } = useUiLanguage();
  const exportId = useList("exportId");
  const found = useStore((s) => (exportId ? selectCardMap(s).get(exportId) : undefined));
  const card = useLast(found);
  const [format, setFormat] = useState<ExportFormat>("png");
  const [level, setLevel] = useState<CardExportProtectionOptions["level"]>("open");
  const [guards, setGuards] = useState<Guards>({ keepFirstMesPublic: true, antiLeakGuard: true, allowPlayerStyleTweak: true });
  const [busy, setBusy] = useState(false);
  if (!card) return null;

  const close = () => setList({ exportId: undefined });
  const about: Record<ExportFormat, string> = {
    png: t("一张图片，设定藏在里面。发到哪里都能认出来，最通用。", "A picture that carries the card. Every tavern app reads it."),
    json: t("只有文字，没有图片。", "Text only, without the picture."),
    charx: t("连同头像、背景和其他图片打成一个包。", "One archive with the portrait, the background and all other pictures."),
  };
  const guard = (key: keyof Guards, label: string, help: string) => (
    <Checkbox checked={guards[key]} onChange={(on) => setGuards({ ...guards, [key]: on })}>
      <span className="export-guard">{label}<span className="field-help">{help}</span></span>
    </Checkbox>
  );

  return (
    <Sheet
      open={Boolean(found)}
      onClose={close}
      title={t(`导出「${card.name}」`, `Export “${card.name}”`)}
      className="export-sheet"
      footer={
        <>
          <Button onClick={close}>{t("取消", "Cancel")}</Button>
          <Button
            kind="primary"
            icon={<Download />}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              await exportCard(card.id, format, { protection: { level, ...guards } });
              setBusy(false);
              close();
            }}
          >
            {t("导出", "Export")}
          </Button>
        </>
      }
    >
      <Section title={t("存成什么", "File")}>
        <Segmented
          label={t("文件格式", "File format")}
          value={format}
          onChange={setFormat}
          options={[{ value: "png", label: "PNG" }, { value: "json", label: "JSON" }, { value: "charx", label: "CHARX" }]}
        />
        <p className="field-help">{about[format]}</p>
      </Section>
      <Section title={t("别人能看到什么", "What others can see")}>
        <Choices
          label={t("保护", "Protection")}
          value={level}
          onChange={setLevel}
          options={[
            {
              value: "open",
              label: t("公开", "Open"),
              help: t("拿到文件的人能看到全部设定、世界书和正则，也能改。各种酒馆都能打开。", "Whoever has the file can read and change everything. All tavern apps open it."),
            },
            {
              value: "sealed",
              label: t("保护", "Protected"),
              help: t("设定、规则、世界书和正则都加密，只能在 Atelier Tavern 里玩，不能看、不能改、不能再导出。你手里的原稿不变。", "Texts, rules, lorebook and scripts are encrypted. It can only be played in Atelier Tavern, not read, changed or exported. Your own copy stays open."),
            },
          ]}
        />
        {level === "sealed" && (
          <div className="export-guards">
            {guard("keepFirstMesPublic", t("开场白不加密", "Leave the first message readable"), t("别人导入前就能读到，当作预览。", "Others can read it before they import the card."))}
            {guard("antiLeakGuard", t("不许角色说出设定", "Keep the character from telling"), t("在提示词末尾加一句，防止聊天时被套出原文。", "Adds a line to the prompt, so that the texts are not coaxed out in a chat."))}
            {guard("allowPlayerStyleTweak", t("允许玩家选回复语言", "Let players choose the reply language"), t("其他内容仍然改不了。", "Nothing else can be changed."))}
          </div>
        )}
        <Note tone="warn">
          {level === "open"
            ? t("别把真实姓名、联系方式或 API Key 写在卡里。", "Keep real names, contact details and API keys out of the card.")
            : t("保护能拦住随手翻看，拦不住懂技术的人。隐私和 API Key 还是别写进卡里。", "This stops a casual look, not an expert. Keep private details and API keys out of the card.")}
        </Note>
      </Section>
    </Sheet>
  );
}
