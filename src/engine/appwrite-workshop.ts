import { Capacitor, CapacitorHttp } from "@capacitor/core";

const endpoint = "https://sgp.cloud.appwrite.io/v1";
const functionPath = "/functions/atelier-workshop/executions";

export function appwriteWorkshopProject(): string {
  const project = import.meta.env?.VITE_ATELIER_WORKSHOP_APPWRITE_PROJECT || "";
  return /^[a-zA-Z0-9][a-zA-Z0-9.-]{0,35}$/.test(project) ? project : "";
}

function sessionKey(project: string): string {
  return `atelier_appwrite_workshop_session_${project}`;
}

async function postAppwrite(project: string, path: string, body: object) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-Appwrite-Project": project,
  };
  const fallback = localStorage.getItem(sessionKey(project));
  if (fallback) headers["X-Fallback-Cookies"] = fallback;

  if (Capacitor.isNativePlatform()) {
    const reply = await CapacitorHttp.post({
      url: endpoint + path,
      headers,
      data: body,
      connectTimeout: 15_000,
      readTimeout: 20_000,
      disableRedirects: true,
    });
    const fallbackCookie = Object.entries(reply.headers)
      .find(([name]) => name.toLowerCase() === "x-fallback-cookies")?.[1];
    if (fallbackCookie) localStorage.setItem(sessionKey(project), String(fallbackCookie));
    const data = typeof reply.data === "string" ? JSON.parse(reply.data) : reply.data;
    return { status: reply.status, data };
  }

  const reply = await fetch(endpoint + path, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    credentials: "include",
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  const fallbackCookie = reply.headers.get("X-Fallback-Cookies");
  if (fallbackCookie) localStorage.setItem(sessionKey(project), fallbackCookie);
  return { status: reply.status, data: await reply.json() };
}

let pendingSession: Promise<void> | undefined;

function signInAppwrite(project: string): Promise<void> {
  pendingSession ??= (async () => {
    localStorage.removeItem(sessionKey(project));
    const reply = await postAppwrite(project, "/account/sessions/anonymous", {});
    if (reply.status !== 201) throw new Error(`工坊匿名登录失败 HTTP ${reply.status}`);
  })().finally(() => { pendingSession = undefined; });
  return pendingSession;
}

export async function callAppwriteWorkshop<T>(project: string, request: object): Promise<T> {
  const body = { async: false, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) };
  const previousSession = localStorage.getItem(sessionKey(project));
  let reply = await postAppwrite(project, functionPath, body);
  if (reply.status === 401) {
    if (pendingSession) {
      await pendingSession;
    } else if (localStorage.getItem(sessionKey(project)) === previousSession) {
      await signInAppwrite(project);
    }
    reply = await postAppwrite(project, functionPath, body);
  }
  if (reply.status !== 201) throw new Error(`工坊服务请求失败 HTTP ${reply.status}`);
  if (typeof reply.data?.responseBody !== "string" || !reply.data.responseBody) {
    throw new Error("工坊服务未返回有效结果");
  }
  const result = JSON.parse(reply.data.responseBody);
  if (typeof result?.error === "string") throw new Error(result.error);
  if (result?.data === undefined) throw new Error("工坊返回了无法识别的结果");
  return result.data as T;
}
