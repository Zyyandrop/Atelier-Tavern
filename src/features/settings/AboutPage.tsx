import { ArrowUpRight } from "lucide-react";
import { isNativeAndroid } from "../../engine/platform-http";
import { useFeature } from "../../modes/features";
import { Section, useUiLanguage } from "../../ui";
import { APP_VERSION } from "../../version";

const REPO = "https://github.com/Zyyandrop/Atelier-Tavern";

export function AboutPage() {
  const { t } = useUiLanguage();
  const network = useFeature("settings.customEndpoint") && !isNativeAndroid();
  const link = (href: string, text: string) => (
    <a className="ext-link" href={href} target="_blank" rel="noopener noreferrer">{text}<ArrowUpRight aria-hidden /></a>
  );
  return (
    <>
      <div className="about-head">
        <img src="/favicon.png" alt="" width={56} height={56} />
        <div>
          <p className="about-name">Atelier Tavern</p>
          <p className="field-help">{t("版本 ", "Version ") + APP_VERSION}</p>
        </div>
      </div>
      <Section title={t("这一版有什么新的", "What is new")}>
        <ul className="about-news">
          <li>{t("整个界面重做了：对话、工坊、创作、设置，手机和电脑都一样顺手。", "The whole interface is new: chats, workshop, studio and settings, on phones and computers.")}</li>
          <li>{t("三种模式：简洁、完整、开发者。只改变看到多少，不动数据。", "Three modes: simple, full and developer. They change what you see, never your data.")}</li>
          <li>{t("外观有原版和典藏版，各有浅色和深色；实验模式里还有 1999 和 2077 两套。", "Two looks, the standard one and the fine edition, each light and dark; the experimental mode adds two more, 1999 and 2077.")}</li>
          <li>{t("自动续写：替你写下一句，或自己把故事演下去。", "Autoplay writes your next line, or plays the story on by itself.")}</li>
          <li>{t("正则和 SillyTavern 完全一样，导入导出不走样。", "Regex scripts work exactly as in SillyTavern, in and out.")}</li>
        </ul>
        <div className="about-links">
          {link(`${REPO}/blob/main/CHANGELOG.md`, t("全部改动", "Every change"))}
          {link(`${REPO}/releases`, t("下载新版本", "New versions"))}
        </div>
      </Section>
      <Section title={t("许可证", "Licence")}>
        <p>{t("自由软件，AGPL-3.0。你可以用、改、分享；改过再分享时，也要公开源代码。", "Free software under the AGPL-3.0. Use it, change it, share it; if you share a changed one, share its source too.")}</p>
        <div className="about-links">{link(REPO, t("源代码", "Source code"))}</div>
        <p className="field-help">
          {t("正则引擎来自 SillyTavern（AGPL-3.0）。字体：思源宋体、霞鹜文楷、Source Serif 4（OFL）。还用了 React、Dexie、DOMPurify 和 Lucide。",
            "The regex engine comes from SillyTavern (AGPL-3.0). Typefaces: Noto Serif SC, LXGW WenKai, Source Serif 4 (OFL). Also built on React, Dexie, DOMPurify and Lucide.")}
        </p>
      </Section>
      {network && (
        <Section title={t("在别的设备上打开", "Open it on another device")}>
          <p className="field-help">
            {t("同一个局域网里，用这台电脑的地址加端口 5173 打开网页；本机服务在端口 3847。", "In the same network, open the address of this computer with port 5173. The local server is at port 3847.")}
          </p>
        </Section>
      )}
    </>
  );
}
