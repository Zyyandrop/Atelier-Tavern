import { useUiLanguage } from "./UiLanguage";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { X } from "lucide-react";

export function ChatDialog({ title, onClose, children, fullScreen = false }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  fullScreen?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useUiLanguage();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={fullScreen
        ? "fixed inset-0 m-0 h-full w-full max-h-none max-w-none overflow-hidden bg-black"
        : "m-auto w-[calc(100%-2rem)] max-w-lg max-h-[85dvh] rounded-2xl border p-4 shadow-xl backdrop:bg-black/50"}
      style={fullScreen ? undefined : {
        background: "var(--surface)", borderColor: "var(--border)", color: "var(--text)",
      }}
    >
      {!fullScreen && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button type="button" className="atelier-btn p-1.5" aria-label={t("关闭", "Close")} onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {children}
    </dialog>
  );
}
