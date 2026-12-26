import { useState } from "react";
import { machine, NEEDS, type Need } from "../../modes/needs";
import { useUiLanguage } from "../../ui";

/** What each of the experimental looks asks of the device this runs on. */
export function NeedsTable() {
  const { t } = useUiLanguage();
  const [here] = useState(() => machine());
  const rows: Array<[Need, string, string?]> = [
    ["saver", t("节能模式", "Energy saver")],
    ["1999", "1999"],
    ["1999-real", "1999", t("加真实光影和磨损", "with real light and wear")],
    ["2077", "2077", t("真实光影不影响", "real light or not")],
  ];
  const title = {
    android: t("安卓手机需要的芯片", "The chip an Android phone needs"),
    ios: t("iPhone 和 iPad 需要的芯片", "The chip an iPhone or iPad needs"),
    computer: t("电脑需要的处理器和显卡", "The processor and graphics a computer needs"),
  }[here];
  return (
    <div className="needs">
      <table data-machine={here}>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">{t("模式", "Mode")}</th>
            <th scope="col">{t("能用", "Runs")}</th>
            <th scope="col">{t("流畅", "Smooth")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([need, name, more]) => (
            <tr key={need}>
              <th scope="row">{name}{more && <small>{more}</small>}</th>
              {(["runs", "smooth"] as const).map((how) => (
                <td key={how}>{NEEDS[here][need][how].map(([zh, en]) => <span key={en}>{t(zh, en)}</span>)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="field-help">
        {here === "computer" && t("不需要独立显卡，最吃力的是处理器。", "No separate graphics card is needed; the processor does most of the work. ")}
        {t("这是在一台电脑上实测后推算的估计，没有逐台试过。更新的型号都可以；觉得卡就开节能模式。", "These are estimates, worked out from measurements on one computer and not tried device by device. Anything newer will do. If it stutters, turn on the energy saver.")}
      </p>
    </div>
  );
}
