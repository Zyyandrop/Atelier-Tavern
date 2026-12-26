import { useEffect, useState } from "react";
import { Download, Upload } from "lucide-react";
import { useStore, errorText, notify } from "../../state/store";
import { Button, confirm, FileButton, Section, Sheet, Switch, useUiLanguage } from "../../ui";
import { countDevice, lastBackup, openBackup, restoreBackup, saveBackup, type Contents, type OpenedBackup } from "./backup";

/** What is in a backup and on the device, side by side when both are known. */
function ContentsTable({ device, backup }: { device: Contents | null; backup?: Contents }) {
  const { t, language } = useUiLanguage();
  const rows: Array<[keyof Contents, string]> = [
    ["cards", t("角色卡和世界", "Cards and worlds")],
    ["sessions", t("对话", "Chats")],
    ["messages", t("消息", "Messages")],
    ["lorebooks", t("世界书条目", "Lorebook entries")],
    ["scripts", t("正则脚本", "Regex scripts")],
    ["personas", t("身份", "Personas")],
  ];
  return (
    <table className="contents">
      {backup && <thead><tr><td /><th scope="col">{t("这台设备", "This device")}</th><th scope="col">{t("备份里", "In the backup")}</th></tr></thead>}
      <tbody>
        {rows.map(([key, name]) => (
          <tr key={key}>
            <th scope="row">{name}</th>
            <td>{device ? device[key].toLocaleString(language) : "…"}</td>
            {backup && <td>{backup[key].toLocaleString(language)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function BackupPage() {
  const { t, language } = useUiLanguage();
  const [device, setDevice] = useState<Contents | null>(null);
  const [withKeys, setWithKeys] = useState(true);
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState<OpenedBackup | null>(null);
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const cards = useStore((s) => s.cards);
  useEffect(() => void countDevice().then(setDevice), [cards]);

  const save = async () => {
    setSaving(true);
    try {
      const path = await saveBackup(withKeys);
      notify(t(`备份已保存：${path}`, `Backup saved: ${path}`));
    } catch (err) {
      notify(t("备份没有存成：", "The backup was not saved: ") + errorText(err));
    } finally {
      setSaving(false);
    }
  };
  const pick = async ([picked]: File[]) => {
    setFailure("");
    try {
      setFile(await openBackup(picked));
      setOpen(true);
    } catch (err) {
      setFailure(errorText(err));
    }
  };
  const restore = async () => {
    if (!file) return;
    const sure = await confirm({
      title: t("用备份替换这里的一切？", "Replace everything here with the backup?"),
      text: t("这台设备上现在的角色卡、对话和设置都会被删掉，找不回来。", "The cards, chats and settings now on this device are deleted and can't be brought back."),
      confirm: t("全部替换", "Replace everything"),
      danger: true,
    });
    if (!sure) return;
    setBusy(true);
    try {
      await restoreBackup(file);
      setOpen(false);
      notify(t("备份已经放回来了。", "The backup is in place."));
    } catch (err) {
      notify(t("没有恢复成功，原来的数据还在：", "Nothing was restored, your data is as it was: ") + errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const last = lastBackup();
  return (
    <>
      <Section
        title={t("存一份", "Save a copy")}
        about={t("所有东西只在这台设备上。换手机、清理数据之前，先存一份。", "Everything is on this device only. Save a copy before you change phones or clear data.")}
      >
        <ContentsTable device={device} />
        <p className="field-help">{t("还有图片、对话背景、提示词预设、连接和全部设置。", "Also pictures, chat backgrounds, prompt presets, connections and all settings.")}</p>
        <Switch
          label={t("把密钥也存进去", "Include the keys")}
          help={withKeys
            ? t("拿到文件的人就能用你的密钥，别发给别人。", "Whoever has the file can use your keys. Do not pass it on.")
            : t("在别的设备上恢复以后，要重新填密钥。", "On another device you will have to add the keys again.")}
          checked={withKeys}
          onChange={setWithKeys}
        />
        <div className="settings-actions">
          <Button kind="primary" icon={<Download />} busy={saving} onClick={() => void save()}>{t("保存备份", "Save a backup")}</Button>
          {last && <span className="field-help">{t("上次 ", "Last one ") + last.toLocaleString(language, { dateStyle: "medium", timeStyle: "short" })}</span>}
        </div>
      </Section>
      <Section
        title={t("放回来", "Bring one back")}
        about={t("备份会替换这台设备上的一切。选了文件以后先给你看里面有什么。", "A backup replaces everything on this device. First you will see what is in it.")}
      >
        <div className="settings-actions">
          <FileButton icon={<Upload />} accept=".json" onFiles={(files) => void pick(files)}>{t("选备份文件", "Choose a backup")}</FileButton>
        </div>
        {failure && <p className="field-error" role="alert">{failure}</p>}
      </Section>
      <Sheet
        open={open}
        onClose={() => !busy && setOpen(false)}
        title={file?.savedAt
          ? t(`${file.savedAt.toLocaleDateString(language)} 的备份`, `Backup of ${file.savedAt.toLocaleDateString(language)}`)
          : t("备份", "Backup")}
        footer={
          <>
            <Button icon={<Download />} busy={saving} onClick={() => void save()}>{t("先存现在的", "Save this device first")}</Button>
            <Button kind="danger" busy={busy} onClick={() => void restore()}>{t("替换", "Replace")}</Button>
          </>
        }
      >
        {file && <ContentsTable device={device} backup={file.contents} />}
      </Sheet>
    </>
  );
}
