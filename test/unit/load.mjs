/* Loads the app's classic scripts in an isolated context, as the browser would, without a DOM. */
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

const JS = new URL("../../js/", import.meta.url);

export function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
  };
}

export function loadApp({ files = ["core", "data", "crypto", "domain", "charts"], config = {}, storage = memoryStorage(), crypto = webcrypto } = {}) {
  const calls = { toast: [], push: 0, logout: 0 };
  const root = { attributes: {}, style: {}, setAttribute(k, v) { this.attributes[k] = v; } };
  const ctx = {
    MORE_CONFIG: config, localStorage: storage, crypto, TextEncoder, TextDecoder, btoa, atob, console, setTimeout, clearTimeout,
    navigator: {}, document: { documentElement: root, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    toast: (m) => calls.toast.push(m), schedulePush: () => { calls.push++; }, logout: () => { calls.logout++; ctx.session = null; },
    typeLabel: (k) => k,
  };
  ctx.window = ctx.top = ctx.self = ctx;
  vm.createContext(ctx);
  for (const name of files) {
    const url = new URL(`${name}.js`, JS);
    vm.runInContext(readFileSync(url, "utf8"), ctx, { filename: url.href });
  }
  ctx.calls = calls;
  return ctx;
}

/* objects created in the other context have other prototypes: compare plain copies */
export const plainCopy = (v) => JSON.parse(JSON.stringify(v));

export function daysAgo(n) {
  const d = new Date(Date.now() - n * 864e5);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, "0")).join("-");
}
