import { addSet, createLocalAccount, expect, test, unlock } from "./fixtures.mjs";

const accounts = (page) => page.evaluate(() => localStorage.getItem("carnet-muscu.accounts.v2"));

test("the landing page leads to the app", async ({ local: page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Ouvrir MORE" }).first().click();
  await expect(page.locator("#lock")).toBeVisible();
});

test("a set is saved, encrypted, and still there after unlocking again", async ({ local: page }) => {
  await createLocalAccount(page);
  await addSet(page, "Leg press", 80, 12);
  await expect.poll(async () => JSON.parse(await accounts(page))[0].data.length).toBeGreaterThan(400);
  expect(await accounts(page)).not.toContain("Leg press");

  await page.reload();
  await expect(page.locator("#lock")).toBeVisible();
  await unlock(page, "wrong password");
  await expect(page.locator("#loginErr")).toContainText("Mot de passe incorrect");
  await expect(page.locator("#loginBtn")).toBeEnabled();
  await unlock(page, "correct horse");
  await expect(page.locator("#machineList")).toContainText("Leg press");
});

test("five wrong passwords block the account, even after a reload", async ({ local: page }) => {
  await createLocalAccount(page);
  await page.reload();
  for (let i = 1; i <= 5; i++) {
    await unlock(page, `wrong ${i}`);
    await expect(page.locator("#loginErr")).toContainText("Mot de passe incorrect");
    if (i < 5) await expect(page.locator("#loginBtn")).toBeEnabled();
  }
  await page.reload();
  await unlock(page, "correct horse");
  await expect(page.locator("#loginErr")).toContainText("Trop d'essais");
  await expect(page.locator("#lock")).toBeVisible();
});

test("account creation refuses a short or mistyped password", async ({ local: page }) => {
  await page.goto("/app.html");
  await page.locator("#newAccBtn").click();
  await page.locator("#cName").fill("ivan");
  await page.locator("#cPw").fill("short");
  await page.locator("#createBtn").click();
  await expect(page.locator("#createErr")).toContainText("au moins 8 caractères");
  await page.locator("#cPw").fill("long enough");
  await page.locator("#cPw2").fill("long enougj");
  await page.locator("#createBtn").click();
  await expect(page.locator("#createErr")).toContainText("ne sont pas identiques");
});

test("an exercise name containing HTML is displayed as text", async ({ local: page }) => {
  const name = '<img src=x onerror="window.hacked=1">';
  await createLocalAccount(page);
  await addSet(page, name, 20, 10, "dos");
  await page.keyboard.press("Escape");
  for (const tab of ["progress", "history", "records", "workout"]) await page.locator(`[data-tab="${tab}"]`).click();
  await expect(page.locator('main img[src="x"]')).toHaveCount(0);
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test("a guided session records each exercise and starts the rest timer", async ({ local: page }) => {
  await createLocalAccount(page, { seed: true });
  await page.locator('[data-tab="workout"]').click();
  await page.locator("[data-start]").first().click();
  await expect(page.locator("#activeWrap")).toContainText("0 / 8 faites");
  await page.locator('[data-do="Pectoraux"]').click();
  await expect(page.locator("#activeWrap")).toContainText("1 / 8 faites");
  await expect(page.locator("#timer")).toBeVisible();
  await page.locator('[data-undo="Pectoraux"]').click();
  await expect(page.locator("#activeWrap")).toContainText("0 / 8 faites");
});

test("« Développé couché » is suggested as a chest exercise, not cardio", async ({ local: page }) => {
  await createLocalAccount(page);
  await page.locator('[data-tab="add"]').click();
  await page.locator("#fMachine").fill("Développé couché");
  await expect(page.locator('[data-ng="pecs"]')).toHaveAttribute("aria-pressed", "true");
});
