import { useEffect, useState } from "react";
import { db } from "../db/database";

export function useAssetUrl(assetId?: string): string | null {
  const [asset, setAsset] = useState<{ id: string; url: string } | null>(null);

  useEffect(() => {
    if (!assetId) {
      setAsset(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;

    db.assets
      .get(assetId)
      .then((rec) => {
        if (!active || !rec?.blob) return;
        objectUrl = URL.createObjectURL(rec.blob);
        setAsset({ id: assetId, url: objectUrl });
      })
      .catch(() => {
        if (active) setAsset(null);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assetId]);

  return asset && asset.id === assetId ? asset.url : null;
}
