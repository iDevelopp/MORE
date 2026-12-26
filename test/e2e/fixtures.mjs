import { test as base, expect } from "@playwright/test";

export { expect };

const URL_ = "https://test-project.supabase.co", KEY = "public-anon-key-for-tests";
export const ACCOUNT = { email: "athlete@example.com", password: "online password", phrase: "a long secret phrase" };

/* In-memory replacement for the few Supabase endpoints the app uses. */
export class FakeSupabase {
  carnets = new Map();
  partages = new Map();
  comments = [];
  requests = [];
  user = { id: "11111111-2222-4333-8444-555555555555", email: ACCOUNT.email };

  async handle(route) {
    const req = route.request(), url = new URL(req.url()), body = req.postDataJSON();
    this.requests.push({ method: req.method(), url: req.url(), body: req.postData() ?? "" });
    const reply = (status, json) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: json === undefined ? "" : JSON.stringify(json) });
    const signedIn = req.headers().authorization === "Bearer access-token";
    switch (`${req.method()} ${url.pathname}`) {
      case "POST /auth/v1/token":
        if (body.email !== ACCOUNT.email || body.password !== ACCOUNT.password) return reply(400, { msg: "Invalid login credentials" });
        return reply(200, { access_token: "access-token", refresh_token: "refresh-token", user: this.user });
      case "POST /rest/v1/rpc/lire_partage": {
        const p = this.partages.get(body.p_id);
        const commentaires = this.comments.filter((c) => c.partage_id === body.p_id).map((c) => ({ data: c.data, at: c.created_at }));
        return reply(200, p ? [{ data: p.data, updated_at: p.updated_at, commentaires }] : []);
      }
      case "POST /rest/v1/rpc/commenter_partage":
        this.comments.push({ id: this.comments.length + 1, partage_id: body.p_id, data: body.p_data, created_at: new Date().toISOString() });
        return reply(204);
    }
    if (!signedIn) return reply(401, { message: "JWT required" });
    switch (`${req.method()} ${url.pathname}`) {
      case "GET /rest/v1/carnets": return reply(200, [...this.carnets.values()]);
      case "POST /rest/v1/carnets": this.carnets.set(body.user_id, body); return reply(201);
      case "POST /rest/v1/partages": this.partages.set(body.id, body); return reply(201);
      case "GET /rest/v1/commentaires": return reply(200, this.comments);
      default: return reply(404, { message: `unexpected ${req.method()} ${url.pathname}` });
    }
  }
}

/* Replaces js/config.js so that no test can reach the real project, and blocks any other external request. */
async function isolate(context, supabase) {
  const config = supabase ? { demo: false, supabaseUrl: URL_, supabaseKey: KEY, allowSignup: false } : { demo: false };
  await context.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await context.route("**/js/config.js*", (r) => r.fulfill({ contentType: "text/javascript", body: `window.MORE_CONFIG = ${JSON.stringify(config)};` }));
  if (supabase) await context.route(`${URL_}/**`, (r) => supabase.handle(r));
}

export const test = base.extend({
  /* fails the test on any uncaught page error */
  errors: [async ({ context }, use) => {
    const errors = [];
    context.on("weberror", (e) => errors.push(String(e.error())));
    await use(errors);
    expect(errors).toEqual([]);
  }, { auto: true }],
  local: async ({ context, page }, use) => { await isolate(context, null); await use(page); },
  supabase: async ({ context }, use) => { const s = new FakeSupabase(); await isolate(context, s); await use(s); },
  /* a second phone: separate storage, same server */
  otherDevice: async ({ browser, contextOptions, supabase, errors }, use) => {
    const context = await browser.newContext(contextOptions);
    context.on("weberror", (e) => errors.push(String(e.error())));
    await isolate(context, supabase);
    await use(await context.newPage());
    await context.close();
  },
});

export async function createLocalAccount(page, { name = "ivan", password = "correct horse", seed = false } = {}) {
  await page.goto("/app.html");
  await page.locator("#newAccBtn").click();
  await page.locator("#cName").fill(name);
  await page.locator("#cPw").fill(password);
  await page.locator("#cPw2").fill(password);
  await page.locator("#cSeed").setChecked(seed);
  await page.locator("#createBtn").click();
  await expect(page.locator("#lock")).toBeHidden();
}

export async function unlock(page, password) {
  await page.locator("#loginPw").fill(password);
  await page.locator("#loginBtn").click();
}

export async function signIn(page, { email, password, phrase } = ACCOUNT) {
  await page.goto("/app.html");
  await page.locator("#rEmail").fill(email);
  await page.locator("#rPw").fill(password);
  await page.locator("#rPhrase").fill(phrase);
  await page.locator("#restoreBtn").click();
}

export async function addSet(page, name, weight, reps, group) {
  await page.locator('[data-tab="add"]').click();
  await page.locator("#fMachine").fill(name);
  await page.locator("#fWeight").fill(String(weight));
  for (const id of ["#fR1", "#fR2", "#fR3"]) await page.locator(id).fill(String(reps));
  if (group) await page.locator(`[data-ng="${group}"]`).click();
  await page.locator("#addForm").getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator("#mTitle")).toHaveText(name);
}
