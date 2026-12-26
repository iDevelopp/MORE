import { ACCOUNT, addSet, expect, signIn, test } from "./fixtures.mjs";

test("sets reach a second phone, and the server only ever sees encrypted data", async ({ supabase, page, otherDevice }) => {
  await signIn(page);
  await expect(page.locator("#lock")).toBeHidden();
  await addSet(page, "Leg press", 80, 12);
  await expect.poll(() => supabase.carnets.size).toBe(1);

  const [{ data }] = supabase.carnets.values();
  expect(Object.keys(data).sort()).toEqual(["alg", "ct", "iv", "kdf", "salt", "v"]);
  const sent = supabase.requests.map((r) => r.url + r.body).join("\n");
  expect(sent).not.toContain("Leg press");
  expect(sent).not.toContain(ACCOUNT.phrase);

  await signIn(otherDevice, { ...ACCOUNT, phrase: "not the right phrase" });
  await expect(otherDevice.locator("#restoreErr")).toContainText("Phrase secrète incorrecte");
  await signIn(otherDevice);
  await expect(otherDevice.locator("#machineList")).toContainText("Leg press");
});

test("a wrong online password is reported", async ({ supabase, page }) => {
  await signIn(page, { ...ACCOUNT, password: "wrong password" });
  await expect(page.locator("#restoreErr")).toContainText("E-mail ou mot de passe en ligne incorrect");
  expect(supabase.carnets.size).toBe(0);
});

test("a coach follows a shared link and comments; the key never leaves the browsers", async ({ supabase, page, otherDevice }) => {
  await signIn(page);
  await addSet(page, "Leg press", 80, 12);
  await page.keyboard.press("Escape");
  await expect(page.locator("#machineOverlay")).toBeHidden();
  await page.locator("#settingsBtn").click();
  await page.locator('[data-go="share"]').click();
  await page.locator("#shLabel").fill("Coach");
  await page.locator("#shCreate").click();
  await expect(page.locator("#shareMsg")).toContainText("Lien créé");
  const link = await page.evaluate(() => shareUrl(state.shares[0]));
  const key = link.split(".").pop();

  await otherDevice.goto(link);
  await expect(otherDevice.locator("#content")).toContainText("Leg press");
  await otherDevice.locator("[data-comment]").first().click();
  await otherDevice.locator("#cName").fill("Sam");
  await otherDevice.locator("#cText").fill("Belle série <b>!</b>");
  await otherDevice.locator("[data-send]").click();
  await expect(otherDevice.locator(".cmt")).toContainText("Belle série <b>!</b>");

  await page.evaluate(() => fetchComments());
  await expect(page.locator("#historyList .cmt")).toHaveCount(1);
  expect(await page.locator("#historyList .cmt p").textContent()).toBe("Belle série <b>!</b>");

  const sent = supabase.requests.map((r) => r.url + r.body).join("\n");
  for (const secret of [key, "Belle série", "Leg press"]) expect(sent).not.toContain(secret);
});

test("an incomplete or unknown shared link explains the problem", async ({ supabase, page }) => {
  await page.goto("/suivi.html");
  await expect(page.locator("#title")).toHaveText("Lien incomplet");
  await page.goto(`/suivi.html#${"a".repeat(22)}.${"b".repeat(43)}`);
  await page.reload();
  await expect(page.locator("#title")).toHaveText("Lien désactivé");
  expect(supabase.requests.at(-1).url).not.toContain("b".repeat(43));
});
