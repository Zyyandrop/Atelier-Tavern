import asyncio
import base64
import json
import os
import subprocess
import sys
import tempfile
import urllib.request

REPO = r"E:\LocalAI\ComfyUI\custom_nodes\codex_integrated_furry"
sys.path.insert(0, os.path.join(REPO, "tests"))
import browser_job_flow as bjf

OUT_DIR = r"C:\Users\ASUS\.t3\scratch\2026-11-23-e-localai-tools-handoff-gemini-3b9af779\scratch\shots_tavern_v2"
os.makedirs(OUT_DIR, exist_ok=True)
APP_URL = "http://127.0.0.1:5173"


async def save_shot(tab, name):
    res = await tab.call("Page.captureScreenshot", format="png")
    data = res.get("data") or res.get("result", {}).get("data")
    out = os.path.join(OUT_DIR, name)
    with open(out, "wb") as f:
        f.write(base64.b64decode(data))
    return out


async def run_all():
    ud = tempfile.mkdtemp(prefix="tavern_clean_")
    port = 9282
    proc = subprocess.Popen(
        [
            bjf.CHROME,
            f"--remote-debugging-port={port}",
            f"--user-data-dir={ud}",
            "--headless=new",
            "--no-first-run",
            "--no-default-browser-check",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        ws_url = None
        for _ in range(50):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=1) as r:
                    tabs = json.loads(r.read().decode())
                    for t in tabs:
                        if t.get("type") == "page":
                            ws_url = t["webSocketDebuggerUrl"]
                            break
                if ws_url:
                    break
            except Exception:
                await asyncio.sleep(0.15)
        assert ws_url, "Chrome CDP failed"

        async with bjf.aiohttp.ClientSession() as session:
            async with session.ws_connect(ws_url, max_msg_size=64 * 1024 * 1024) as ws:
                tab = bjf.Tab(ws)
                pump = asyncio.create_task(tab.pump())
                await tab.call("Page.enable")
                await tab.call("Runtime.enable")
                await tab.call(
                    "Emulation.setDeviceMetricsOverride",
                    width=1440,
                    height=900,
                    deviceScaleFactor=1,
                    mobile=False,
                )
                await tab.call("Page.navigate", url=APP_URL)

                for _ in range(60):
                    if await tab.js("document.body.innerText.includes('纯净空白')"):
                        break
                    await asyncio.sleep(0.15)

                # 1. Verify Zero-Preset Clean Slate (0 built-in cards, 0 sessions, NO Anthropic/DeepSeek channels)
                clean_check = await tab.js("""(async () => {
                    const txt = document.body.innerText;
                    const db = await new Promise((resolve, reject) => {
                        const req = indexedDB.open('AtelierTavernDB');
                        req.onsuccess = () => resolve(req.result);
                        req.onerror = () => reject(req.error);
                    });
                    const countStore = (name) => new Promise((resolve, reject) => {
                        const tx = db.transaction(name, 'readonly');
                        const req = tx.objectStore(name).getAll();
                        req.onsuccess = () => resolve(req.result);
                        req.onerror = () => reject(req.error);
                    });
                    const [cards, sessions, apis, prompts] = await Promise.all([
                        countStore('cards'),
                        countStore('sessions'),
                        countStore('apiPresets'),
                        countStore('promptPresets'),
                    ]);
                    db.close();
                    return {
                        zeroCards: cards.length === 0,
                        zeroSessions: sessions.length === 0,
                        onlyOneOpenRouterApi: apis.length === 1 && apis[0].protocol === 'openrouter',
                        noAnthropicChannel: !apis.some(a => a.protocol === 'anthropic'),
                        noPrewrittenPromptText: prompts.every(p => p.blocks.every(b => !(b.content || '').trim())),
                        showsEmptyWelcome: txt.includes('当前暂无角色卡与会话'),
                    };
                })()""")
                assert all(clean_check.values()), f"Clean slate check failed: {clean_check}"
                await save_shot(tab, "10_clean_slate_empty.png")

                # 2. Verify Settings -> API & Billing has NO Anthropic direct option + has OpenRouter top-up
                await tab.js("""(() => {
                    const btn = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('OpenRouter 设置'));
                    if (btn) btn.click();
                })()""")
                await asyncio.sleep(0.25)
                settings_check = await tab.js("""(() => {
                    const txt = document.body.innerText;
                    const opts = [...document.querySelectorAll('option')].map(o => o.textContent || '');
                    const topup = document.querySelector('[data-settings-topup]');
                    const submitBtn = document.querySelector('[data-submit-api-btn]');
                    return {
                        noAnthropicOption: !opts.some(o => o.includes('Anthropic 原生')),
                        hasOpenRouterOption: opts.some(o => o.includes('OpenRouter')),
                        hasTopupLink: topup?.getAttribute('href') === 'https://openrouter.ai/settings/credits',
                        hasBillingUrlField: txt.includes('自定义充值链接'),
                        hasSubmitBtn: Boolean(submitBtn) && submitBtn.textContent?.includes('保存并验证连接'),
                        hasQuickModelGrid: txt.includes('Opus 5.5') && txt.includes('Fable 5.2') && txt.includes('DeepSeek V4 Pro'),
                        hasParamHints: txt.includes('Temperature（创意度）') && txt.includes('Top-P（选词范围）') && txt.includes('Max Tokens（回复长度上限）'),
                    };
                })()""")
                assert all(settings_check.values()), f"Settings check failed: {settings_check}"
                await save_shot(tab, "09_settings_api_billing.png")
                await tab.js("""(() => {
                    const closeBtn = document.querySelector('.fixed.inset-0 button');
                    if (closeBtn) closeBtn.click();
                })()""")
                await asyncio.sleep(0.2)

                # 3. Verify Furry Plaza immediately returns plentiful real Furry cards (default empty q, requireLorebook=false)
                await tab.js("""(() => {
                    const btn = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('去 Furry 广场'));
                    if (btn) btn.click();
                })()""")
                for _ in range(90):
                    ready_zh = await tab.js("""(() => {
                        const cards = document.querySelectorAll('article');
                        const txt = document.body.innerText;
                        return cards.length >= 3 && txt.includes('纯兽') && !txt.includes('正在后台执行');
                    })()""")
                    if ready_zh:
                        break
                    await asyncio.sleep(0.25)
                plaza_check = await tab.js("""(() => {
                    const cards = [...document.querySelectorAll('article')];
                    const txt = document.body.innerText;
                    const pageInd = document.querySelector('[data-page-indicator="true"]')?.textContent || '';
                    const craftBadges = [...document.querySelectorAll('[data-craft-badge]')].map(el => el.getAttribute('data-craft-badge'));
                    return {
                        cardCount: cards.length,
                        hasPlentyFurryCards: cards.length >= 3,
                        hasCraftBadges: craftBadges.length >= 3 && craftBadges.every(t => t === 'S' || t === 'A'),
                        hasTotalPagesIndicator: /第\s*1\s*\/\s*\d+\s*页/.test(pageInd),
                        pageIndicator: pageInd.trim(),
                        hasAutoTranslatedZh: txt.includes('自动译中 · 开') && (txt.includes('#福瑞') || txt.includes('#兽人') || txt.includes('纯兽')),
                        noCatgirlOrWesternLeak: !txt.toLowerCase().includes('#catgirl') && !txt.includes('Helluva Boss') && !txt.includes('Magical Girl') && !txt.includes('Helpful Fox Senko') && !txt.includes('Zootopiabest'),
                    };
                })()""")
                assert (
                    plaza_check["hasPlentyFurryCards"]
                    and plaza_check["hasCraftBadges"]
                    and plaza_check["hasTotalPagesIndicator"]
                    and plaza_check["hasAutoTranslatedZh"]
                    and plaza_check["noCatgirlOrWesternLeak"]
                ), f"Furry plaza check failed: {plaza_check}"
                await save_shot(tab, "05_furry_plaza_filters.png")

                # 4. Mobile 390x844 Furry Plaza check: compact collapsible filter bar + 0px overflow
                await tab.call(
                    "Emulation.setDeviceMetricsOverride",
                    width=390,
                    height=844,
                    deviceScaleFactor=2,
                    mobile=True,
                )
                await asyncio.sleep(0.3)
                mobile_plaza_check = await tab.js("""(() => {
                    const headerH = document.querySelector('header')?.getBoundingClientRect().height || 999;
                    const overflow = document.documentElement.scrollWidth - window.innerWidth;
                    return {
                        headerCompactOnMobile: headerH < 230,
                        headerH: Math.round(headerH),
                        overflow,
                        visibleCardCount: document.querySelectorAll('article').length,
                    };
                })()""")
                assert mobile_plaza_check["headerCompactOnMobile"] and mobile_plaza_check["overflow"] <= 1, f"Mobile plaza failed: {mobile_plaza_check}"
                await save_shot(tab, "11_mobile_furry_plaza_compact.png")

                assert len(tab.errors) == 0, f"Console errors: {tab.errors}"
                print(json.dumps({
                    "clean_check": clean_check,
                    "settings_check": settings_check,
                    "plaza_check": plaza_check,
                    "mobile_plaza_check": mobile_plaza_check,
                    "console_errors": tab.errors,
                }, indent=2, ensure_ascii=False))
                print("ALL CLEAN-SLATE + FURRY PLAZA + MOBILE + BILLING E2E CHECKS PASSED!")
                pump.cancel()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    asyncio.run(run_all())
