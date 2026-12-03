import { liveQuery } from "dexie";
import { useEffect, useState } from "react";
import { db } from "../db/database";
import type { ChatAppearance } from "../types/models";

export function useChatAppearance(sessionId?: string) {
  const [record, setRecord] = useState<ChatAppearance>();
  const current = record?.sessionId === sessionId ? record : undefined;
  const image = current?.image;
  const [preview, setPreview] = useState<{ image: Blob; url: string }>();

  useEffect(() => {
    if (!sessionId) return;
    const subscription = liveQuery(() => db.chatAppearances.get(sessionId)).subscribe({
      next: setRecord,
      error: () => setRecord(undefined),
    });
    return () => subscription.unsubscribe();
  }, [sessionId]);

  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    setPreview({ image, url });
    return () => URL.revokeObjectURL(url);
  }, [image]);

  async function save(change: Partial<Omit<ChatAppearance, "sessionId">>) {
    if (!sessionId) return;
    await db.transaction("rw", [db.sessions, db.chatAppearances], async () => {
      if (!await db.sessions.get(sessionId)) return;
      const previous = await db.chatAppearances.get(sessionId);
      await db.chatAppearances.put({
        opacity: 35, fit: "cover", enabled: true, ...previous, ...change, sessionId,
      });
    });
  }

  return { appearance: current, customUrl: preview?.image === image ? preview?.url : undefined, save };
}
