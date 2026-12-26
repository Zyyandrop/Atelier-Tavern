import { useRef } from "react";
import { fileInputAccept } from "../../../engine/platform-http";

/** Asks for files from a menu, where no button of its own can stand. */
export function usePickFiles(accept: string) {
  const input = useRef<HTMLInputElement>(null);
  const answer = useRef<(files: File[]) => void>(() => {});
  return {
    pick: (onFiles: (files: File[]) => void) => {
      answer.current = onFiles;
      input.current?.click();
    },
    input: (
      <input
        ref={input}
        type="file"
        hidden
        accept={fileInputAccept(accept)}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) answer.current(files);
        }}
      />
    ),
  };
}
