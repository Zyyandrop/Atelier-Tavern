import { ArrowRightLeft, Compass, FileInput, PawPrint, PenLine } from "lucide-react";
import { useRef } from "react";
import { importFiles } from "../../state/library";
import { openDialog, openSection } from "../../state/navigation";
import { FileButton, IMPORT_TYPES, useUiLanguage } from "../../ui";
import { writeCard } from "./actions";

/** The ways to get a character, from the easiest to the most work. */
export function Offers() {
  const { t } = useUiLanguage();
  const files = useRef<HTMLButtonElement>(null);
  const ways = [
    { icon: <Compass />, name: t("去工坊挑一位", "Find one in the workshop"), text: t("别人写好的，点一下就能聊", "Written by others, ready to talk"), go: () => openSection("discover") },
    { icon: <FileInput />, name: t("导入角色卡", "Import a card"), text: t("PNG、JSON 或 CHARX 文件", "A PNG, JSON or CHARX file"), go: () => files.current?.click() },
    { icon: <PenLine />, name: t("自己写一位", "Write your own"), text: t("从一个名字开始", "It starts with a name"), go: () => void writeCard() },
    { icon: <ArrowRightLeft />, name: t("从 FurryBar 搬过来", "Bring one from FurryBar"), text: t("粘贴原文，自动整理", "Paste the text, it gets sorted"), go: () => openDialog("migrate") },
  ];
  return (
    <div className="offer-ways">
      {ways.map((way) => (
        <button key={way.name} type="button" className="offer-way" onClick={way.go}>
          <span className="offer-way-icon" aria-hidden>{way.icon}</span>
          <span className="offer-way-text">
            <span className="offer-way-name">{way.name}</span>
            <span className="offer-way-about">{way.text}</span>
          </span>
        </button>
      ))}
      <FilePicker ref={files} />
    </div>
  );
}

/** Stands behind menu items and rows that pick files: press it with `click()`. */
export function FilePicker({ ref }: { ref: React.Ref<HTMLButtonElement> }) {
  return (
    <span hidden>
      <FileButton ref={ref} accept={IMPORT_TYPES} multiple onFiles={(files) => void importFiles(files)} />
    </span>
  );
}

/** Nothing here yet: what this place is, and how to begin. */
export function FirstUse() {
  const { t } = useUiLanguage();
  return (
    <section className="first-use">
      <div className="first-fan" aria-hidden><span /><span /><span><PawPrint /></span></div>
      <h1 className="first-title">{t("在这里，和你喜欢的角色把故事写下去。", "Meet a character here, and write the story together.")}</h1>
      <Offers />
    </section>
  );
}

