import assert from "node:assert/strict";
import { createDecipheriv, createHash, pbkdf2Sync } from "node:crypto";
import { test } from "node:test";
import { loadApp, memoryStorage, plainCopy } from "./load.mjs";

const KEY = "carnet-muscu.accounts.v2";
const stored = (storage) => JSON.parse(storage.getItem(KEY));

/* unlocks an account the way the login form does */
async function unlock(app, acc, password) {
  const key = await app.deriveKey(password, app.unb64(acc.salt));
  return plainCopy(await app.decrypt(key, acc));
}

test("the fallback SHA-256 matches Node's for every padding length", () => {
  const app = loadApp();
  for (let n = 0; n <= 130; n++) {
    const s = "é".repeat(n % 3) + "a".repeat(n);
    assert.equal(app.sha256(s), createHash("sha256").update(s).digest("hex"), `length ${n}`);
  }
});

test("accounts are stored as PBKDF2-SHA-256 (250,000) + AES-256-GCM, checked with another implementation", async () => {
  const storage = memoryStorage(), app = loadApp({ storage });
  await app.createAccount("ivan", "correct horse", app.normalize({ notes: { "2026-01-01": "secret note" } }));
  const [acc] = stored(storage);
  assert.doesNotMatch(storage.getItem(KEY), /secret note/);

  const key = pbkdf2Sync("correct horse", Buffer.from(acc.salt, "base64"), 250000, 32, "sha256");
  const sealed = Buffer.from(acc.data, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(acc.iv, "base64"));
  decipher.setAuthTag(sealed.subarray(-16));
  const text = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]).toString();
  assert.equal(JSON.parse(text).notes["2026-01-01"], "secret note");
});

test("a wrong password or altered data is rejected", async () => {
  const app = loadApp();
  const { acc } = await app.createAccount("ivan", "correct horse", app.normalize(null));
  await assert.rejects(unlock(app, acc, "wrong horse"), { name: "OperationError" });
  const bytes = app.unb64(acc.data);
  bytes[0] ^= 1;
  await assert.rejects(unlock(app, { ...acc, data: app.b64(bytes) }, "correct horse"), { name: "OperationError" });
});

test("salts and initialisation vectors are never reused", async () => {
  const app = loadApp(), data = app.normalize(null);
  const a = await app.createAccount("a", "same password", data), b = await app.createAccount("b", "same password", data);
  assert.notEqual(a.acc.salt, b.acc.salt);
  assert.notEqual((await app.encrypt(a.key, data)).iv, (await app.encrypt(a.key, data)).iv);
});

test("save encrypts the current state again", async () => {
  const storage = memoryStorage(), app = loadApp({ storage });
  const { acc, key } = await app.createAccount("ivan", "correct horse", app.normalize(null));
  app.session = { id: acc.id, key, salt: acc.salt };
  app.state.notes["2026-01-01"] = "after";
  app.save();
  await app.saveQueue;
  assert.equal(app.calls.push, 1);
  assert.equal((await unlock(app, stored(storage)[0], "correct horse")).notes["2026-01-01"], "after");
});

test("a password changed in another tab is not overwritten and locks this one", async () => {
  const storage = memoryStorage(), app = loadApp({ storage });
  const { acc, key } = await app.createAccount("ivan", "correct horse", app.normalize(null));
  app.session = { id: acc.id, key, salt: acc.salt };
  storage.setItem(KEY, JSON.stringify([{ ...stored(storage)[0], salt: "b3RoZXIgc2FsdA==", data: "new", krev: 2 }]));
  app.save();
  await app.saveQueue;
  assert.equal(app.calls.logout, 1);
  assert.equal(stored(storage)[0].data, "new");
  app.writeAccounts(app.accounts);
  assert.equal(stored(storage)[0].data, "new", "the most recent version is kept");
});

test("without Web Crypto, the account falls back to a salted hash and plain data", async () => {
  const storage = memoryStorage(), app = loadApp({ storage, crypto: null });
  assert.equal(app.hasCrypto, false);
  const { acc, key } = await app.createAccount("ivan", "correct horse", app.normalize(null));
  assert.equal(key, null);
  assert.equal(acc.mode, "hash");
  assert.equal(app.slowHash("correct horse", acc.salt), acc.hash);
  assert.notEqual(app.slowHash("wrong horse", acc.salt), acc.hash);
  app.session = { id: acc.id, key: null };
  app.state.notes["2026-01-01"] = "plain";
  app.save();
  assert.equal(stored(storage)[0].plain.notes["2026-01-01"], "plain");
});

test("corrupt or unexpected account storage is ignored", () => {
  assert.equal(loadApp({ storage: memoryStorage({ [KEY]: "{broken" }) }).accounts.length, 0);
  const acc = (id) => ({ id, name: "n", salt: "s" });
  const list = [acc("aaaa"), acc("<b>"), { id: "bbbb" }, acc("cccc"), acc("dddd"), acc("eeee")];
  assert.deepEqual(loadApp({ storage: memoryStorage({ [KEY]: JSON.stringify(list) }) }).accounts.map((a) => a.id).join(), ["aaaa", "cccc", "dddd"].join());
});

test("a full storage is reported instead of failing silently", async () => {
  const storage = memoryStorage(), app = loadApp({ storage });
  const { acc, key } = await app.createAccount("ivan", "correct horse", app.normalize(null));
  app.session = { id: acc.id, key, salt: acc.salt };
  storage.setItem = () => { throw new Error("QuotaExceededError"); };
  app.save();
  await app.saveQueue;
  assert.deepEqual(app.calls.toast, ["Impossible d'enregistrer sur cet appareil"]);
});

test("the demo account exists only in demo mode and imports the first version's data", async () => {
  const none = loadApp();
  await none.ensureDemo();
  assert.equal(none.accounts.length, 0);

  const old = { entries: [{ id: "abcd", date: "2026-01-01", machine: "Ancien", weight: 10, reps: [1, 1, 1] }] };
  const storage = memoryStorage({ "carnet-muscu.v1": JSON.stringify(old) });
  const demo = loadApp({ storage, config: { demo: true } });
  await demo.ensureDemo();
  assert.equal((await unlock(demo, demo.accounts[0], "1234")).entries[0].machine, "Ancien");
  assert.equal(storage.getItem("carnet-muscu.v1"), null);
});
