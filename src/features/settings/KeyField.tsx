import { useState } from "react";
import { ClipboardPaste, Eye, EyeOff } from "lucide-react";
import { notify } from "../../state/store";
import { IconButton, TextInput, useSavedText, useUiLanguage } from "../../ui";

/** A secret: hidden until one asks to see it, and saved as soon as it is pasted. */
export function KeyField({ value, onSave, label, placeholder, autoFocus }: {
  value: string;
  onSave: (value: string) => void;
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const { t } = useUiLanguage();
  const [shown, setShown] = useState(false);
  // A line break or a space that came along with the copy is never part of a key.
  const field = useSavedText(value, (key) => onSave(key.replace(/\s+/g, "")), 400);
  const paste = async () => {
    try {
      field.onChange((await navigator.clipboard.readText()).trim());
    } catch {
      notify(t("这里读不到剪贴板。请在格子里长按，再选「粘贴」。", "The clipboard can't be read here. Hold the field, then choose Paste."));
    }
  };
  return (
    <div className="key-field">
      <TextInput
        {...field}
        type={shown ? "text" : "password"}
        mono
        aria-label={label}
        placeholder={placeholder}
        autoFocus={autoFocus}
        // Not a password: the browser must not offer to keep it, nor correct it.
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        data-1p-ignore
        data-lpignore="true"
      />
      <IconButton
        label={shown ? t("藏起来", "Hide it") : t("显示", "Show it")}
        pressed={shown}
        onClick={() => setShown(!shown)}
      >
        {shown ? <EyeOff /> : <Eye />}
      </IconButton>
      {!field.value && (
        <IconButton label={t("粘贴", "Paste")} onClick={() => void paste()}><ClipboardPaste /></IconButton>
      )}
    </div>
  );
}
