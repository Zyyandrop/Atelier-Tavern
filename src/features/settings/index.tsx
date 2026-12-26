import type { SettingsTab } from "../../state/store";
import { AboutPage } from "./AboutPage";
import { ApiPage } from "./ApiPage";
import { BackupPage } from "./BackupPage";
import { CostPage } from "./CostPage";
import { FilterPage } from "./FilterPage";
import { useOpenGroup } from "./groups";
import { LookPage } from "./LookPage";
import { Page } from "./Page";
import { ReadingPage } from "./ReadingPage";
import { StoryPage } from "./StoryPage";
import "./settings.css";
import "./welcome.css";

export { SettingsSide } from "./Side";
export { Welcome } from "./Welcome";

const PAGES: Record<SettingsTab, () => React.ReactNode> = {
  look: LookPage,
  api: ApiPage,
  reading: ReadingPage,
  chat: StoryPage,
  cost: CostPage,
  filter: FilterPage,
  backup: BackupPage,
  about: AboutPage,
};

/** The open group. */
export function SettingsMain() {
  const { id, name } = useOpenGroup();
  const Content = PAGES[id];
  return <Page key={id} title={name()}><Content /></Page>;
}
