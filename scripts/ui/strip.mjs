import { writeFile } from "node:fs/promises";

/**
 * Pictures of a movement at the given times (ms after the change), side by side.
 * The browser's own clock is held, so the times are exact however slow the
 * machine is: CSS animations, transitions, requestAnimationFrame and timers.
 */
export async function filmStrip(page, out, times, act) {
  const cdp = await page.context().newCDPSession(page);
  const shots = [];
  const size = page.viewportSize();
  let resolveBudget;
  cdp.on("Emulation.virtualTimeBudgetExpired", () => resolveBudget?.());
  const advance = (budget) => new Promise((resolve) => {
    resolveBudget = resolve;
    void cdp.send("Emulation.setVirtualTimePolicy", { policy: "advance", budget });
  });
  await cdp.send("Emulation.setVirtualTimePolicy", { policy: "pause" });
  const acting = act();
  // The change needs a few frames of real time to begin.
  await advance(1);
  let now = 1;
  for (const time of times) {
    if (time > now) await advance(time - now);
    now = Math.max(now, time);
    const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
    shots.push({ time, data });
  }
  await cdp.send("Emulation.setVirtualTimePolicy", { policy: "advance", budget: 5000 });
  await acting;
  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width: Math.min(2400, shots.length * 320), height: 760 });
  await sheet.setContent(`<body style="margin:0;display:flex;background:#777;font:14px sans-serif">${shots.map((s) =>
    `<figure style="margin:0 4px 0 0;width:${100 / shots.length}%"><figcaption>${s.time} ms</figcaption><img style="width:100%;display:block" src="data:image/png;base64,${s.data}"></figure>`).join("")}`);
  await sheet.waitForTimeout(300);
  await writeFile(out, await sheet.locator("body").screenshot());
  await sheet.close();
  void size;
}
