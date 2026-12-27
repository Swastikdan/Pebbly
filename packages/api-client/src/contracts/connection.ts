import routes from "./routes.json";

export { routes };

export function nativePlayPath(fileId: number) {
  return `${routes.play}/${fileId}?native=1`;
}

export function downloadPath(fileId: number) {
  return `${routes.download}/${fileId}`;
}

// Nitro uses a native HTTP bridge for trusted LAN certificates. Keep the
// request construction independent of browser globals and cookie storage.
export function connectionClient<T>(
  request: (
    path: string,
    init: { method: string; headers: Record<string, string>; body?: string },
  ) => Promise<T>,
) {
  return {
    status: () =>
      request(routes.status, { method: "GET", headers: { Accept: "application/json" } }),
    account: (path: string, body?: unknown, method?: string) =>
      request(routes.auth + path, {
        method: method ?? (body === undefined ? "GET" : "POST"),
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
  };
}

// Nitro does not provide the browser URL implementation.
export function normalizeServerAddress(raw: string) {
  const value = String(raw ?? "").trim();
  if (!value) throw new Error("Enter the server address.");
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !/^https?:\/\//i.test(value))
    throw new Error("The server address must start with http:// or https://.");
  if (/\s|\\/.test(value)) throw new Error("That server address is not valid.");
  const loopback = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?=[:/?#]|$)/i.test(value);
  const withScheme = /^https?:\/\//i.test(value)
    ? value
    : `${loopback ? "http" : "https"}://${value}`;
  const match = withScheme.match(/^(https?):\/\/([^/?#\s]+)(\/[^?#]*)?/i);
  if (!match) throw new Error("That server address is not valid.");
  const protocol = match[1]!.toLowerCase();
  const authority = match[2]!;
  if (!authority || authority.includes("@"))
    throw new Error("Do not put credentials in the server address.");
  const host = authority.replace(/:\d+$/, "");
  if (!host) throw new Error("The server address is missing a host.");
  const basePath = (match[3] ?? "").replace(/\/+$/, "");
  return `${protocol}://${authority}${basePath}`;
}
