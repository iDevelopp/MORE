import assert from "node:assert/strict";
import { test } from "node:test";
import { loadApp, plainCopy } from "./load.mjs";

const app = loadApp();
const normalize = (d) => plainCopy(app.normalize(d));

test("normalize turns anything into a valid empty log", () => {
  const empty = normalize(null);
  assert.deepEqual(empty.entries, []);
  assert.deepEqual(empty.settings, { rest: 90, warmup: true, seen: 0 });
  assert.equal(empty.sync, null);
  for (const junk of ["text", 12, [], { entries: "x", profile: 3, meta: 4, routines: {}, notes: 5, shares: 6, active: 7, settings: 8 }]) {
    assert.deepEqual(normalize(junk), empty);
  }
});

test("a valid log survives normalize unchanged", () => {
  const log = normalize({ entries: app.seed(), routines: app.seedRoutines(), notes: { "2026-10-02": "ok" }, updatedAt: 5 });
  assert.ok(log.entries.length > 30);
  assert.deepEqual(normalize(log), log);
});

test("each kind of entry keeps only its own bounded fields", () => {
  const [load, cardio, floor, oldTimed] = normalize({ entries: [
    { id: "abcd1", date: "2026-01-02", machine: " Leg\u0000 press ", weight: 5000, reps: [12, -3, "7.6", 9], evil: 1 },
    { id: "abcd2", date: "2026-01-02", machine: "Tapis", kind: "cardio", minutes: 99999, km: "4.5", incline: -1 },
    { id: "abcd3", date: "2026-01-02", machine: "Gainage", kind: "sol", reps: [10], dur: 45.4 },
    { id: "abcd4", date: "2026-01-02", machine: "Planche", timed: true, reps: [30, 30, 20] },
  ] }).entries;
  assert.deepEqual(load, { id: "abcd1", date: "2026-01-02", machine: "Leg press", weight: 1000, reps: [12, 0, 8] });
  assert.deepEqual(cardio, { id: "abcd2", date: "2026-01-02", machine: "Tapis", kind: "cardio", minutes: 1440, km: 4.5, incline: 0 });
  assert.deepEqual(floor, { id: "abcd3", date: "2026-01-02", machine: "Gainage", kind: "sol", weight: 0, reps: [10, 0, 0], dur: 45 });
  assert.deepEqual([oldTimed.reps, oldTimed.dur], [[0, 0, 0], 80]);
});

test("entries without a usable date or name are dropped, unsafe ids replaced", () => {
  const { entries } = normalize({ entries: [
    null, "x", { date: "02/01/2026", machine: "A" }, { date: "2026-01-02", machine: "  " },
    { id: '"><script>', date: "2026-01-02", machine: "A" },
  ] });
  assert.equal(entries.length, 1);
  assert.match(entries[0].id, /^[a-z0-9]{4,40}$/i);
});

test("synchronisation is only accepted towards supabase.co over https", () => {
  const sync = (url) => normalize({ sync: { url, key: "k", email: "a@b.fr", uid: "not-a-uuid", phrase: "p", salt: "bad salt" } }).sync;
  for (const url of ["https://evil.example", "http://abc.supabase.co", "https://abc.supabase.co.evil.example", "https://abc.supabase.co/x"]) {
    assert.equal(sync(url), null, url);
  }
  const ok = sync("https://abc.supabase.co");
  assert.deepEqual([ok.uid, ok.salt, ok.phrase], [null, null, "p"]);
});

test("profile, meta, routines, notes, shares and session are filtered", () => {
  const d = normalize({
    profile: { height: 900, weights: [{ id: "wwww", date: "2026-01-01", weight: 70 }, { date: "bad", weight: 70 }, { date: "2026-01-01", weight: -1 }] },
    meta: { "Leg press": { group: "jambes", equip: "machine" }, Curl: { group: "<b>", equip: "x" }, Bad: null },
    routines: [{ id: "rrrr", name: "Haut", machines: ["A", "", "B"], warm: false, goals: { A: { t: "3 × 12", r: [12, 12, 12], d: 30, m: 8 }, B: null } }, { name: "Sans liste" }],
    notes: { "2026-01-01": "x".repeat(2000), bad: "y", "2026-01-02": 3 },
    shares: [{ id: "a".repeat(22), key: "b".repeat(43), notes: true, weight: "yes" }, { id: "short", key: "b".repeat(43) }],
    active: { rid: "rrrr", date: "2026-01-01", done: { A: "abcd", B: 4 } },
    settings: { rest: 61, warmup: false },
  });
  assert.deepEqual(d.profile, { height: 250, weights: [{ id: "wwww", date: "2026-01-01", weight: 70 }] });
  assert.deepEqual(d.meta, { "Leg press": { group: "jambes", equip: "machine" }, Curl: {} });
  assert.deepEqual(d.routines, [{ id: "rrrr", name: "Haut", machines: ["A", "B"], warm: false, goals: { A: { t: "3 × 12", r: [12, 12, 12], d: 30, m: 8 } } }]);
  assert.deepEqual([Object.keys(d.notes), d.notes["2026-01-01"].length], [["2026-01-01"], 1000]);
  assert.deepEqual([d.shares.length, d.shares[0].label, d.shares[0].notes, d.shares[0].weight], [1, "Suivi", true, false]);
  assert.deepEqual(d.active.done, { A: "abcd" });
  assert.deepEqual([d.settings.rest, d.settings.warmup], [90, false]);
});

test("addTemplate adds a routine without overwriting existing choices", () => {
  const a = loadApp();
  a.state.meta.Squats = { group: "autre" };
  const r = a.addTemplate("domicile");
  assert.equal(a.state.routines.length, 1);
  assert.equal(r.warm, false);
  assert.deepEqual(plainCopy(a.state.meta.Squats), { group: "autre", equip: "sol" });
  assert.equal(a.addTemplate("inconnu"), null);
});

test("an export never contains synchronisation secrets", () => {
  const a = loadApp();
  a.state.sync = { access: "token", phrase: "secret phrase" };
  assert.doesNotMatch(JSON.stringify(a.exportData()), /token|secret/);
});
