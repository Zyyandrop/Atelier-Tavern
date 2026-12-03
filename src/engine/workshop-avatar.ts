const MAX_CARD_BYTES = 128_000;
const MAX_AVATAR_BYTES = 32_000;

export function readWorkshopAvatar(raw: unknown): Blob | null {
  if (!raw || typeof raw !== "object" || !("atelier_workshop_avatar" in raw)) return null;
  const value = raw.atelier_workshop_avatar;
  if (typeof value !== "string" || value.length > Math.ceil(MAX_AVATAR_BYTES / 3) * 4) return null;
  try {
    const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
    if (bytes.length < 4 || bytes.length > MAX_AVATAR_BYTES ||
        bytes[0] !== 0xff || bytes[1] !== 0xd8 ||
        bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return null;
    return new Blob([bytes], { type: "image/jpeg" });
  } catch {
    return null;
  }
}

export async function embedWorkshopAvatar(card: object, image: Blob): Promise<string> {
  const url = URL.createObjectURL(image);
  try {
    const source = new Image();
    source.src = url;
    await source.decode();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("设备无法处理头像");
    for (const edge of [320, 240, 160, 96]) {
      const scale = Math.min(1, edge / Math.max(source.naturalWidth, source.naturalHeight));
      canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL("image/jpeg", 0.78);
      const prefix = "data:image/jpeg;base64,";
      if (!encoded.startsWith(prefix)) break;
      const result = JSON.stringify({ ...card, atelier_workshop_avatar: encoded.slice(prefix.length) });
      if (readWorkshopAvatar(JSON.parse(result)) && new TextEncoder().encode(result).length <= MAX_CARD_BYTES) return result;
    }
    throw new Error("角色卡和头像超过工坊大小限制。可以换一张更简单的头像，或缩减卡片内容。");
  } finally {
    URL.revokeObjectURL(url);
  }
}
