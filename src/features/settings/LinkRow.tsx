import { ChevronRight } from "lucide-react";

/** A row that leads elsewhere, with what is set there. All of it can be tapped. */
export function LinkRow({ title, text, value, onClick }: { title: string; text: string; value?: string; onClick: () => void }) {
  return (
    <li className="row link-row">
      <button type="button" className="row-main" onClick={onClick}>
        <span className="row-text">
          <span className="row-title">{title}</span>
          <span className="row-sub">{text}</span>
        </span>
        {value && <span className="link-value">{value}</span>}
        <ChevronRight className="settings-arrow" aria-hidden />
      </button>
    </li>
  );
}
