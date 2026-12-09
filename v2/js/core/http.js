export class HttpError extends Error {
  constructor(message, { status = 0, cause = null } = {}) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.cause = cause;
  }
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = 120000, signal = null) {
  const ctrl = new AbortController();
  const forward = () => ctrl.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) ctrl.abort(signal.reason);
    else signal.addEventListener("abort", forward, { once: true });
  }
  const timer = setTimeout(() => ctrl.abort(new HttpError("請求逾時", { status: 408 })), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    if (!res.ok) {
      let detail = "";
      try { detail = (await res.text()).slice(0, 300); } catch { /* ignore */ }
      throw new HttpError(`${res.status} ${res.statusText}${detail ? ` · ${detail}` : ""}`, { status: res.status });
    }
    return res;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (ctrl.signal.aborted) throw new HttpError("請求已取消或逾時", { status: 408, cause: err });
    throw new HttpError(String(err?.message || err), { cause: err });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forward);
  }
}

export async function fetchJson(url, options = {}, timeoutMs = 120000, signal = null) {
  const res = await fetchWithTimeout(url, options, timeoutMs, signal);
  return res.json();
}

export function isAborted(err) {
  return err?.name === "AbortError" || err?.status === 408 || /取消|abort/i.test(String(err?.message || ""));
}
