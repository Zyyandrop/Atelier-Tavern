import type { ReactNode } from "react";
import { Maximize2 } from "lucide-react";
import { Field, IconButton, TextArea, TextInput, useFieldId, useSavedText, useUiLanguage } from "../../../ui";

/** A labelled text that saves itself when it is left, or after a pause. */
export function SavedField({ label, value, save, rows, maxRows = 12, help, placeholder, mono, onEnlarge, action }: {
  label: string;
  value: string;
  save: (value: string) => unknown;
  /** More than one line */
  rows?: number;
  maxRows?: number;
  help?: ReactNode;
  placeholder?: string;
  mono?: boolean;
  /** Opens the same text in a large window */
  onEnlarge?: () => void;
  action?: ReactNode;
}) {
  const id = useFieldId();
  const { t } = useUiLanguage();
  const field = useSavedText(value, (next) => void save(next));
  return (
    <Field
      label={label}
      help={help}
      htmlFor={id}
      action={action ?? (onEnlarge && (
        <IconButton
          size="small"
          label={t(`在大窗口里写：${label}`, `Write in a large window: ${label}`)}
          onClick={() => {
            field.onBlur();
            onEnlarge();
          }}
        >
          <Maximize2 />
        </IconButton>
      ))}
    >
      {rows
        ? <TextArea id={id} rows={rows} maxRows={maxRows} mono={mono} placeholder={placeholder} {...field} />
        : <TextInput id={id} mono={mono} placeholder={placeholder} {...field} />}
    </Field>
  );
}
