/* The pages reference scripts and styles with ?v=<first 10 characters of the file's SHA-256>. A forgotten update
   would leave returning visitors on an old cached file. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const ROOT = new URL("../../", import.meta.url);

for (const page of ["index.html", "app.html", "suivi.html"]) {
  test(`${page}: cache versions match the files`, () => {
    const refs = [...readFileSync(new URL(page, ROOT), "utf8").matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)(?:\?v=(\w+))?"/g)];
    assert.ok(refs.length > 0);
    for (const [, file, version] of refs) {
      const hash = createHash("sha256").update(readFileSync(new URL(file, ROOT))).digest("hex").slice(0, 10);
      assert.equal(version, hash, `${file} changed: use ?v=${hash}`);
    }
  });
}
