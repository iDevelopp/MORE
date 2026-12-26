import { readFileSync, readdirSync } from "node:fs";
import js from "@eslint/js";
import globals from "globals";

/* The app is made of classic scripts that share one global scope: collect what each file declares at
   the top level, so that `no-undef` still catches a name that exists nowhere. */
const shared = {};
for (const file of readdirSync("js").filter((f) => f.endsWith(".js"))) {
  for (const line of readFileSync(`js/${file}`, "utf8").split("\n")) {
    const fn = /^function ([\w$]+)/.exec(line);
    if (fn) shared[fn[1]] = "writable";
    if (!line.startsWith("var ")) continue;
    for (const [, name] of line.matchAll(/(?:^var|,)\s+(\w+)\s*(?==|,|;)/g)) shared[name] = "writable";
  }
}

export default [
  { ignores: ["node_modules/", "test-results/", "playwright-report/"] },
  js.configs.recommended,
  {
    files: ["js/*.js"],
    languageOptions: { ecmaVersion: 2018, sourceType: "script", globals: { ...globals.browser, ...shared } },
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-redeclare": ["error", { builtinGlobals: false }],
      /* top-level functions are used from the other files */
      "no-unused-vars": ["warn", { vars: "local", args: "none", caughtErrors: "none" }],
      /* input cleaning removes control characters on purpose */
      "no-control-regex": "off",
      "no-useless-escape": "warn",
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
    },
  },
  /* browser tests also run code inside the page, where the app's globals exist */
  { files: ["test/**/*.mjs", "*.mjs"], languageOptions: { globals: { ...globals.node, ...globals.browser, ...shared } } },
];
