import assert from "node:assert/strict";
import { test } from "node:test";
import { daysAgo, loadApp, memoryStorage } from "./load.mjs";

const app = loadApp();

test("esc neutralises every character that is special in HTML", () => {
  assert.equal(app.esc(`<img src="x" onerror='a&b'>`), "&lt;img src=&quot;x&quot; onerror=&#39;a&amp;b&#39;&gt;");
});

test("num accepts the French decimal comma and rejects text", () => {
  assert.equal(app.num("42,5"), 42.5);
  assert.ok(Number.isNaN(app.num("abc")));
  assert.ok(Number.isNaN(app.num("")));
});

test("plain removes accents and case", () => assert.equal(app.plain("Épaules à 90"), "epaules a 90"));

test("niceStep picks a readable chart step", () => {
  for (const [range, step] of [[0, 1], [1, 1], [1.7, 2], [2.3, 2.5], [4, 5], [7, 10], [130, 200]]) assert.equal(app.niceStep(range), step);
});

test("ago describes a date relative to today", () => {
  assert.equal(app.ago(daysAgo(0)), "aujourd'hui");
  assert.equal(app.ago(daysAgo(1)), "hier");
  assert.equal(app.ago(daysAgo(9)), "il y a 9 j");
});

test("armed runs the callback only on the second press", () => {
  const btn = { dataset: {}, textContent: "Supprimer" };
  let runs = 0;
  const press = () => app.armed(btn, "Supprimer", "Touche encore", () => runs++);
  press();
  assert.deepEqual([runs, btn.textContent], [0, "Touche encore"]);
  press();
  assert.deepEqual([runs, btn.textContent], [1, "Supprimer"]);
});

test("the saved theme is applied at load", () => {
  const theme = (value) => loadApp({ storage: memoryStorage(value ? { "cm-theme": value } : {}) }).document.documentElement.attributes["data-theme"];
  assert.equal(theme("light"), "light");
  assert.equal(theme("dark"), "dark");
  assert.equal(theme(null), "dark");
});
