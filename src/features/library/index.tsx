import { DropZone } from "./DropZone";
import { GroupDialog } from "./GroupDialog";
import { MigrateDialog } from "./migrate/MigrateDialog";
import "./library.css";
import "./dialogs.css";

export { LibrarySide } from "./Side";

/** The windows of dialog "group" and "migrate", and the place where files are dropped. */
export function LibraryDialogs() {
  return (
    <>
      <GroupDialog />
      <MigrateDialog />
      <DropZone />
    </>
  );
}
