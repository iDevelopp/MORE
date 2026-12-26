import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { daysAgo, loadApp, plainCopy } from "./load.mjs";

const app = loadApp();
let n = 0;
const load = (machine, weight, reps, days = 1) => ({ id: `id${n++}xx`, date: daysAgo(days), machine, weight, reps: Array(3).fill(reps) });
const floor = (reps, dur) => ({ ...load("Pompes", 0, reps), kind: "sol", dur });
const run = (km, minutes, extra = {}) => ({ id: `id${n++}xx`, date: daysAgo(1), machine: "Tapis de course", kind: "cardio", km, minutes, incline: 0, ...extra });
const nbsp = (s) => s.replace(/[\u00a0\u202f]/g, " ");

beforeEach(() => { app.state = app.normalize(null); });

test("muscle group and equipment are guessed from the name", () => {
  const groups = { "Leg press": "jambes", "Développé couché": "pecs", "Tapis de course": "cardio", "Épaules machine": "epaules", "Curl marteau": "bras", Tirage: "dos", Crunch: "abdos", Xyz: null };
  for (const [name, group] of Object.entries(groups)) assert.equal(app.guessGroup(name), group, name);
  assert.equal(app.groupOf("Xyz"), "autre");
  app.state.meta["Leg press"] = { group: "autre", equip: "halteres" };
  assert.equal(app.groupOf("Leg press"), "autre", "the user's choice wins");
  assert.equal(app.typeOf("Leg press"), "halteres");
  assert.equal(app.typeOf("Gainage"), "sol");
  assert.equal(app.typeOf("Vélo"), "course");
  assert.equal(app.typeOf("Chest"), "machine");
  assert.equal(app.gdef("dos").label, "Dos");
  assert.equal(app.gdef("nope"), null);
});

test("history decides the type once an exercise has been done", () => {
  app.state.entries.push(run(5, 30), floor(10, 0));
  assert.equal(app.typeOf("Tapis de course"), "course");
  assert.equal(app.typeOf("Pompes"), "sol");
  assert.equal(app.machineIsCardio("Tapis de course"), true);
  assert.equal(app.machineIsCardio("Pompes"), false);
  assert.equal(app.machineIsCardio("Rameur"), true);
});

test("byMachine sorts sessions by date and canonical reuses the existing spelling", () => {
  app.state.entries.push(load("Leg press", 60, 10, 1), load("Leg press", 50, 10, 5));
  app.state.routines.push({ machines: ["Abdos"] });
  assert.deepEqual(plainCopy(app.byMachine()["Leg press"].map((e) => e.weight)), [50, 60]);
  assert.deepEqual(plainCopy(app.allMachineNames()), ["Abdos", "Leg press"]);
  assert.equal(app.canonical("  leg   PRESS "), "Leg press");
  assert.equal(app.canonical("nouvelle machine"), "Nouvelle machine");
});

test("the main value and its label depend on the kind of exercise", () => {
  const cases = [
    [load("A", 42.5, 10), 42.5, "42,5 kg", "10 · 10 · 10"],
    [run(5, 30, { incline: 2 }), 5, "5 km", "30 min · 2 %"],
    [floor(10, 0), 30, "30 reps", "10 · 10 · 10"],
    [floor(0, 75), 75, "1 min 15", "1 min 15"],
  ];
  for (const [e, value, text, detail] of cases) {
    assert.equal(app.pv(e), value);
    assert.equal(nbsp(app.pvTxt(e)), text);
    assert.equal(nbsp(app.detailTxt(e)), detail);
    assert.match(app.bigHtml(e), /\d/);
  }
  assert.equal(app.fmtDur(45), "45 s");
  assert.equal(app.fmtDur(120), "2 min");
});

test("metrics: volume, Epley estimate and speed", () => {
  const e = load("A", 60, 10);
  assert.equal(app.METRICS.volume.f(e), 1800);
  assert.equal(app.METRICS.orm.f(e), 80);
  assert.equal(app.METRICS.reps.f(e), 30);
  assert.equal(app.METRICS.speed.f(run(5, 30)), 10);
  assert.equal(app.METRICS.speed.f(run(5, 0)), 0);
  assert.deepEqual(["weight", "poids"].map((k) => app.METRICS[k].f(e)), [60, 60]);
  assert.deepEqual(["km", "minutes"].map((k) => app.METRICS[k].f(run(5, 30))), [5, 30]);
  assert.equal(app.METRICS.dur.f(e), 0);
});

test("status: rising, stable, or not done for 14 days", () => {
  assert.equal(app.status([load("A", 40, 10, 3), load("A", 45, 10, 1)]), "up");
  assert.equal(app.status([load("A", 40, 10, 1)]), "flat");
  assert.equal(app.status([load("A", 45, 10, 3), load("A", 40, 10, 1)]), "flat");
  assert.equal(app.status([load("A", 40, 10, 13)]), "flat");
  assert.equal(app.status([load("A", 40, 10, 14)]), "old");
});

test("suggested load: progressive overload rules", () => {
  const next = (...l) => { const s = app.suggest(l); return s && [s.w, s.up]; };
  assert.deepEqual(next(load("Chest", 40, 12)), [42.5, true], "3 × 12 reached");
  assert.deepEqual(next(load("Chest", 100, 12)), [105, true], "bigger step from 100 kg");
  assert.deepEqual(next(load("Curl haltères", 10, 12)), [12, true], "2 kg step for dumbbells");
  assert.deepEqual(next(load("Chest", 40, 10)), [40, false], "one session at 10 is not enough");
  assert.deepEqual(next(load("Chest", 40, 10), load("Chest", 40, 10)), [42.5, true], "two solid sessions");
  assert.deepEqual(next(load("Chest", 35, 10), load("Chest", 40, 10)), [40, false], "different loads");
  assert.equal(app.suggest([floor(10, 0)]).label, "+2 reps");
  assert.equal(app.suggest([floor(0, 30)]).label, "+10 s");
  assert.equal(app.suggest([run(5, 30)]), null);
  assert.equal(app.suggest([]), null);
});

test("records: only sessions that beat the previous best count", () => {
  const e = [load("A", 40, 10, 5), load("A", 45, 10, 4), load("A", 45, 10, 3), load("A", 42, 10, 2), load("A", 50, 10, 1)];
  app.state.entries.push(...e);
  assert.deepEqual(Object.keys(app.prIds()), [e[1].id, e[4].id]);
  assert.equal(app.bestOf(e), e[4]);
  assert.equal(app.bestOf([]), null);
});

test("charts stay finite for any number of points", () => {
  for (const weights of [[40], [40, 40], [0, 0, 0], [40, 45, 42.5, 60, 80]]) {
    const list = weights.map((w, i) => load("A", w, 10, 60 - i * 10)), svg = {};
    app.drawChart(svg, list, app.pv);
    for (const html of [svg.innerHTML, app.spark(list, "#fff", "g1")]) assert.doesNotMatch(html, /NaN|Infinity|undefined/);
    assert.equal(svg.innerHTML.match(/<circle/g).length, weights.length + 1);
  }
  const empty = {};
  app.drawChart(empty, [], app.pv);
  assert.match(empty.innerHTML, /Pas encore de données/);
});
