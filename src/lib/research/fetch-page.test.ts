import { describe, expect, it } from "vitest";
import { fetchPage } from "./fetch-page";

const html = `<html><head><title>Admission</title></head><body><main><p>${"Applications close on 1 May 2027. ".repeat(20)}</p></main></body></html>`;

function networkError(code: string) {
  return Object.assign(new TypeError("fetch failed"), { cause: { code } });
}

describe("fetchPage", () => {
  it("retries once when a download is cut off", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      if (calls === 1) throw networkError("UND_ERR_RES_CONTENT_LENGTH_MISMATCH");
      return new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    }) as typeof fetch;

    const result = await fetchPage("https://uni.example/admission", { fetchImpl });
    expect(calls).toBe(2);
    expect(result.ok && result.text).toContain("Applications close on 1 May 2027.");
  });

  it("does not retry a timeout and reports the failure", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      throw networkError("UND_ERR_CONNECT_TIMEOUT");
    }) as typeof fetch;

    const result = await fetchPage("https://uni.example/admission", { fetchImpl });
    expect(calls).toBe(1);
    expect(result).toMatchObject({ ok: false, httpStatus: null });
  });
});
