import { useEffect, useState } from "react";
import { db } from "../db/database";

/**
 * Object URLs of the pictures on screen, shared by everyone who shows them. One
 * that nobody shows is kept for a while: lists come and go, and without this
 * every avatar would blink.
 */
const KEEP_MS = 60_000;
const urls = new Map<string, { url: string; users: number; timer?: ReturnType<typeof setTimeout> }>();

export function useAssetUrl(assetId?: string): string | null {
  const [, showLoaded] = useState(0);

  useEffect(() => {
    if (!assetId) return;
    let active = true;
    let using = false;
    const use = () => {
      const entry = urls.get(assetId);
      if (!entry || !active) return;
      clearTimeout(entry.timer);
      entry.users++;
      using = true;
    };
    if (urls.has(assetId)) use();
    else {
      db.assets.get(assetId).then(
        (row) => {
          if (row?.blob && !urls.has(assetId)) urls.set(assetId, { url: URL.createObjectURL(row.blob), users: 0 });
          use();
          if (active) showLoaded((n) => n + 1);
        },
        () => {}
      );
    }
    return () => {
      active = false;
      const entry = urls.get(assetId);
      if (!using || !entry || --entry.users > 0) return;
      entry.timer = setTimeout(() => {
        URL.revokeObjectURL(entry.url);
        urls.delete(assetId);
      }, KEEP_MS);
    };
  }, [assetId]);

  return (assetId && urls.get(assetId)?.url) || null;
}
