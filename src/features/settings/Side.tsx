import { Fragment } from "react";
import { ChevronRight } from "lucide-react";
import { useMode } from "../../modes/features";
import { lookOf } from "../../looks";
import { openSettings, WIDE } from "../../state/navigation";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import { APP_VERSION } from "../../version";
import { cx, PageHead, useMedia, useUiLanguage } from "../../ui";
import { groupsFor, useGroupValues, useOpenGroup } from "./groups";

/** The parts of a value, each in an element of its own. */
const parts = (text: string) => text.split(" · ").map((part, i) => <Fragment key={i}>{i > 0 && " · "}<span>{part}</span></Fragment>);

/** The groups, each with what it is set to. */
export function SettingsSide() {
  const { t } = useUiLanguage();
  const wide = useMedia(WIDE);
  const open = useOpenGroup();
  const values = useGroupValues();
  const inParts = useStore((s) => lookOf(selectSettings(s).uiStyle).partsOfValues);
  return (
    <div className="stage-scroll">
      <div className="side-pad">
        <PageHead title={t("设置", "Settings")} word="PROGRAM" turned={3} figure={APP_VERSION} />
        <ul className="settings-groups" aria-label={t("设置", "Settings")}>
          {groupsFor(useMode()).map((group) => {
            const value = values[group.id];
            const current = wide && group.id === open.id;
            return (
              <li key={group.id} className={cx("settings-group", current && "is-current")}>
                <button
                  type="button"
                  className="settings-group-button"
                  aria-current={current || undefined}
                  onClick={() => void openSettings(group.id)}
                >
                  <span className="settings-group-icon" aria-hidden>{group.icon}</span>
                  <span className="settings-group-text">
                    <span className="settings-group-name">{group.name()}</span>
                    <span className={cx("settings-group-value", value.warn && "is-warn")}>{inParts ? parts(value.text) : value.text}</span>
                  </span>
                  <ChevronRight className="settings-group-arrow" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
