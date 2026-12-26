import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { ArrowLeft } from "lucide-react";
import { useBackLayer } from "../../../state/navigation";
import { IconButton } from "../../../ui";

/** The element of the workbench that scrolls. */
export const BenchScroll = createContext<RefObject<HTMLElement | null>>({ current: null });

/**
 * A page inside of a tab: one thing out of its list. Closing it, or going back,
 * returns to the list as it was left.
 */
export function usePage<T>() {
  const scroll = useContext(BenchScroll);
  const [page, setPage] = useState<T | null>(null);
  const left = useRef<{ top: number; focus: Element | null } | null>(null);
  const isOpen = page !== null;

  const open = (next: T) => {
    left.current ??= { top: scroll.current?.scrollTop ?? 0, focus: document.activeElement };
    setPage(next);
  };
  const close = () => setPage(null);
  useBackLayer(isOpen, close);

  useLayoutEffect(() => {
    const area = scroll.current;
    if (!area) return;
    if (isOpen) {
      area.scrollTop = 0;
    } else if (left.current) {
      area.scrollTop = left.current.top;
      (left.current.focus as HTMLElement | null)?.focus?.({ preventScroll: true });
      left.current = null;
    }
  }, [isOpen, scroll]);

  return { page, open, close };
}

/** The list stays in the tree while a page is open, so that nothing in it is lost. */
export function Pages({ page, children }: { page: ReactNode; children: ReactNode }) {
  return (
    <>
      {page}
      <div className="bench-list" hidden={Boolean(page)}>{children}</div>
    </>
  );
}

export function Page({ title, onBack, backLabel, actions, children }: {
  title: ReactNode;
  onBack: () => void;
  /** Where the arrow leads: read aloud */
  backLabel: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus({ preventScroll: true }), []);
  return (
    <section className="bench-page">
      <header className="bench-page-head">
        <IconButton ref={back} label={backLabel} onClick={onBack}><ArrowLeft /></IconButton>
        <h3 className="bench-page-title">{title}</h3>
        {actions}
      </header>
      {children}
    </section>
  );
}
