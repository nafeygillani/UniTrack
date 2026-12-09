import { extractText } from "unpdf";
import { cleanText, normalizeHtml, toAbsoluteUrl, type PageLink } from "./normalize";

export type FetchMethod = "HTTP" | "PDF" | "DEEPSEEK";

export type FetchedPage = {
  ok: true;
  method: FetchMethod;
  httpStatus: number | null;
  finalUrl: string;
  title: string;
  text: string;
  links: PageLink[];
};

export type FetchFailure = {
  ok: false;
  httpStatus: number | null;
  error: string;
};

export type FetchResult = FetchedPage | FetchFailure;

export type FetchOptions = {
  /** Enables the DeepSeek Fetch API fallback for JavaScript-only or blocked pages. */
  deepseekApiKey?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36 UniTrackBot/0.1";
const MAX_BYTES = 15 * 1024 * 1024;
/** Below this many characters an HTML page is treated as "rendered by JavaScript". */
export const MIN_USEFUL_TEXT = 400;
/** Statuses where a different fetcher may still succeed (bot walls, rate limits). */
const RETRY_ELSEWHERE_STATUSES = new Set([401, 403, 405, 406, 429, 500, 502, 503, 504]);

/**
 * Fetches one official page: plain HTTP first, PDF text when it is a PDF,
 * and the DeepSeek Fetch API when the page is empty without JavaScript or
 * blocks plain requests.
 */
export async function fetchPage(url: string, options: FetchOptions = {}): Promise<FetchResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  // Some university servers take ~30 s to send a 1 MB admission-call PDF.
  const timeoutMs = options.timeoutMs ?? 90_000;

  let direct: FetchResult = { ok: false, httpStatus: null, error: "not fetched" };
  // A download cut off midway (connection reset, short body) is retried once;
  // a timeout is not, since the same slow server would only time out again.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      direct = await fetchDirect(url, fetchImpl, timeoutMs);
      break;
    } catch (error) {
      direct = { ok: false, httpStatus: null, error: describeError(error) };
      if (isTimeout(error)) break;
    }
  }

  const needsFallback = direct.ok
    ? direct.method === "HTTP" && direct.text.length < MIN_USEFUL_TEXT
    : direct.httpStatus === null || RETRY_ELSEWHERE_STATUSES.has(direct.httpStatus);

  if (!needsFallback || !options.deepseekApiKey) return direct;

  const viaDeepseek = await fetchViaDeepseek(url, options.deepseekApiKey, fetchImpl, 60_000);
  if (viaDeepseek.ok && viaDeepseek.text.length > (direct.ok ? direct.text.length : 0)) {
    return viaDeepseek;
  }
  if (direct.ok) return direct;
  return viaDeepseek.ok ? viaDeepseek : { ...direct, error: `${direct.error}; DeepSeek fetch: ${viaDeepseek.error}` };
}

async function fetchDirect(url: string, fetchImpl: typeof fetch, timeoutMs: number): Promise<FetchResult> {
  const response = await fetchImpl(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8",
      "Accept-Language": "en,en-GB;q=0.9,de;q=0.5,it;q=0.5",
    },
  });
  const finalUrl = response.url || url;
  if (!response.ok) {
    return { ok: false, httpStatus: response.status, error: `HTTP ${response.status} ${response.statusText}`.trim() };
  }

  const buffer = await readLimited(response);
  const contentType = response.headers.get("content-type") ?? "";
  const isPdf = contentType.includes("application/pdf") || isPdfBytes(buffer);

  if (isPdf) {
    const { text } = await extractText(new Uint8Array(buffer), { mergePages: true });
    return {
      ok: true,
      method: "PDF",
      httpStatus: response.status,
      finalUrl,
      title: "",
      text: cleanText(text),
      links: [],
    };
  }

  const html = new TextDecoder(charsetOf(contentType)).decode(buffer);
  const page = normalizeHtml(html, finalUrl);
  return { ok: true, method: "HTTP", httpStatus: response.status, finalUrl, ...page };
}

type DeepseekFetchResponse = { title?: string; content?: string; error?: { message?: string } };

async function fetchViaDeepseek(
  url: string,
  apiKey: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<FetchResult> {
  try {
    const response = await fetchImpl("https://api.deepseek.com/v1/tools/fetch", {
      method: "POST",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const body = (await response.json().catch(() => ({}))) as DeepseekFetchResponse;
    if (!response.ok || !body.content) {
      return {
        ok: false,
        httpStatus: response.status,
        error: body.error?.message ?? `DeepSeek fetch returned HTTP ${response.status}`,
      };
    }
    return {
      ok: true,
      method: "DEEPSEEK",
      httpStatus: response.status,
      finalUrl: url,
      title: body.title ?? "",
      text: cleanText(body.content),
      links: markdownLinks(body.content, url),
    };
  } catch (error) {
    return { ok: false, httpStatus: null, error: `DeepSeek fetch failed: ${describeError(error)}` };
  }
}

/** Pulls [text](url) links out of Markdown. */
export function markdownLinks(markdown: string, base: string): PageLink[] {
  const links: PageLink[] = [];
  const seen = new Set<string>();
  for (const match of markdown.matchAll(/\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const url = toAbsoluteUrl(match[2], base);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    links.push({ url, text: match[1].trim().slice(0, 200) });
  }
  return links;
}

async function readLimited(response: Response): Promise<ArrayBuffer> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) throw new Error(`Page is too large (${declared} bytes)`);
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > MAX_BYTES) throw new Error(`Page is too large (${buffer.byteLength} bytes)`);
  return buffer;
}

function isPdfBytes(buffer: ArrayBuffer): boolean {
  const head = new Uint8Array(buffer.slice(0, 5));
  return String.fromCharCode(...head) === "%PDF-";
}

function charsetOf(contentType: string): string {
  const charset = /charset=([^;]+)/i.exec(contentType)?.[1]?.trim().toLowerCase();
  try {
    return charset ? new TextDecoder(charset).encoding : "utf-8";
  } catch {
    return "utf-8";
  }
}

function isTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const cause = (error as Error & { cause?: { code?: string } }).cause?.code ?? "";
  return error.name === "TimeoutError" || error.name === "AbortError" || cause.includes("TIMEOUT");
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "TimeoutError") return "Timed out";
    const cause = (error as Error & { cause?: { code?: string } }).cause?.code;
    return cause ? `${error.message} (${cause})` : error.message;
  }
  return String(error);
}
