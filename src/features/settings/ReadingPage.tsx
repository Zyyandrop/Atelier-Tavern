import { useRef } from "react";
import { updateSettings } from "../../state/data";
import { selectReading } from "../../state/selectors";
import { useStore } from "../../state/store";
import { Field, Segmented, useGlide, useUiLanguage } from "../../ui";
import { readingFonts, readingSizes } from "./groups";

export function ReadingPage() {
  const { t } = useUiLanguage();
  const { readingFont, readingSize, readingWidth } = useStore(selectReading);
  const sample = useRef<HTMLDivElement>(null);
  useGlide(sample, `${readingFont} ${readingSize} ${readingWidth}`);
  return (
    <div className="reading">
      <div className="reading-sample" ref={sample} aria-label={t("样张", "Sample")}>
        <p>{t(
          "雨把渡口的灯晕开了一圈。狐狸邮差从门里探出头，把挂着门铃的绳子往旁边拨了拨。",
          "The rain drew a ring around the lamp on the quay. The fox who carried the mail put her head out of the door and pushed the bell rope aside."
        )}</p>
        <p>{t("“进来吧。今晚收不到信的人，都可以先喝一杯热茶。”", "“Come in. Whoever gets no letter tonight may have a cup of tea first.”")}</p>
      </div>
      <div className="settings-fields">
        <Field label={t("字体", "Typeface")}>
          <Segmented
            label={t("字体", "Typeface")}
            value={readingFont}
            options={readingFonts()}
            onChange={(font) => void updateSettings({ readingFont: font })}
          />
        </Field>
        <Field label={t("字号", "Size")}>
          <Segmented
            label={t("字号", "Size")}
            value={readingSize}
            options={readingSizes()}
            onChange={(size) => void updateSettings({ readingSize: size })}
          />
        </Field>
        <Field label={t("行宽", "Line width")} help={t("在平板和电脑上才看得出来。", "Shows on tablets and computers only.")}>
          <Segmented
            label={t("行宽", "Line width")}
            value={readingWidth}
            options={[
              { value: 34, label: t("窄", "Narrow") },
              { value: 38, label: t("中", "Medium") },
              { value: 46, label: t("宽", "Wide") },
            ]}
            onChange={(width) => void updateSettings({ readingWidth: width })}
          />
        </Field>
      </div>
    </div>
  );
}
