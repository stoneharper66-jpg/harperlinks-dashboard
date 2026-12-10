// Two features that each have a way of failing silently and expensively.
//
// MODEL CHOICE. output_config.effort is accepted by Opus and Sonnet and
// REJECTED by Haiku 4.5 — the API returns a 400. The engine therefore has to
// omit output_config entirely for a model that doesn't take it, and the only
// way to know it still does is to check. Separately, the budget ledger prices
// a chat turn per turn, so a single flat rate would bill a Haiku turn at the
// Opus rate: five times over, for choosing the cheap one.
//
// ROUTING. Naming an employee RESTRICTS the toolbox and subjects the turn to
// the guard. Routing to someone paused or off shift would hand the work to
// somebody who is then refused permission to do it — strictly worse than not
// routing. These tests are the wall for that.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-models-"));

const models = require("../src/models");
const budget = require("../src/budget");
const router = require("../src/router");
const employees = require("../src/employees");
const tenant = require("../src/tenant");

function inAccount(fn) {
  return tenant.run("main", () => {
    employees.activateSafeDefaults();
    return fn();
  });
}

/* ---------- the model catalogue ---------- */

test("Haiku is flagged as not taking effort — sending it would be a 400", () => {
  const haiku = models.resolve("claude-haiku-4-5");
  assert.equal(haiku.id, "claude-haiku-4-5");
  assert.equal(haiku.effort, false, "Haiku 4.5 rejects output_config.effort");
});

test("the models that do take effort are flagged for it", () => {
  for (const id of ["claude-opus-4-8", "claude-sonnet-5"]) {
    assert.equal(models.resolve(id).effort, true, id + " accepts effort");
  }
});

test("an unknown model id from the request body falls back instead of being sent", () => {
  const m = models.resolve("gpt-4o");
  assert.notEqual(m.id, "gpt-4o", "never forwards an unvetted id to the API");
  assert.equal(m.id, models.DEFAULT_ID);
});

test("a missing model id falls back to the configured default", () => {
  assert.equal(models.resolve(undefined).id, models.DEFAULT_ID);
  assert.equal(models.resolve(null).id, models.DEFAULT_ID);
  assert.equal(models.resolve("").id, models.DEFAULT_ID);
});

test("every offered model carries a price, or a turn would be billed as free", () => {
  for (const m of models.list()) {
    assert.equal(typeof m.price, "number", m.id + " has a price");
    assert.ok(m.price > 0, m.id + " costs something");
  }
});

test("exactly one model is marked as the default", () => {
  assert.equal(models.list().filter((m) => m.default).length, 1);
});

/* ---------- the ledger prices the model that actually ran ---------- */

test("a Haiku turn is not billed at the Opus rate", () => inAccount(() => {
  const opus = budget.canSpend("claude.message", 1, "claude-opus-4-8").cost;
  const haiku = budget.canSpend("claude.message", 1, "claude-haiku-4-5").cost;
  const sonnet = budget.canSpend("claude.message", 1, "claude-sonnet-5").cost;
  assert.ok(haiku < sonnet, "Haiku costs less than Sonnet");
  assert.ok(sonnet < opus, "Sonnet costs less than Opus");
  // picking the cheapest model must be a real saving, not a rounding one
  assert.ok(opus / haiku > 3, "Opus is several times the price of Haiku");
}));

test("recording a turn without a model still bills, at the default rate", () => inAccount(() => {
  const withNone = budget.canSpend("claude.message", 1).cost;
  assert.ok(withNone > 0, "an unpriced turn is never free");
}));

/* ---------- effort ---------- */

test("the five levels map to the real API values, with Ultracode at the ceiling", () => {
  const got = models.listEfforts().map((e) => e.id + "=" + e.api).join(",");
  assert.equal(got, "low=low,medium=medium,high=high,max=xhigh,ultracode=max");
});

test("max_tokens never crosses the SDK's non-streaming ceiling", () => {
  // The SDK throws before sending if 60min * max_tokens / 128000 > 10min,
  // which is 21,333 tokens. The engine calls messages.create non-streaming,
  // so anything above that is an exception, not a slow request.
  for (const e of models.listEfforts()) {
    const estimatedMinutes = (60 * e.maxTokens) / 128000;
    assert.ok(estimatedMinutes <= 10, e.name + " at " + e.maxTokens + " would make the SDK throw");
  }
});

test("harder effort costs more, and high stays the measured baseline", () => inAccount(() => {
  const at = (eff) => budget.canSpend("claude.message", 1, "claude-opus-4-8", eff).cost;
  assert.ok(at("low") < at("medium"), "low < medium");
  assert.ok(at("medium") < at("high"), "medium < high");
  assert.ok(at("high") < at("max"), "high < max");
  assert.ok(at("max") < at("ultracode"), "max < ultracode");
  // no effort given means the default level (medium since Dec 10, to save spend)
  assert.equal(at(models.DEFAULT_EFFORT), budget.canSpend("claude.message", 1, "claude-opus-4-8").cost);
  assert.equal(models.DEFAULT_EFFORT, "medium");
  assert.ok(at("ultracode") / at("low") > 5, "the range is wide enough to matter to the cap");
}));

test("effort does not change the price of a model that cannot use it", () => inAccount(() => {
  const low = budget.canSpend("claude.message", 1, "claude-haiku-4-5", "low").cost;
  const ultra = budget.canSpend("claude.message", 1, "claude-haiku-4-5", "ultracode").cost;
  assert.equal(low, ultra, "Haiku ignores effort, so it cannot be billed for it");
}));

test("an unknown effort from the request body falls back to the default", () => {
  assert.equal(models.resolveEffort("turbo").id, models.DEFAULT_EFFORT);
  assert.equal(models.resolveEffort(undefined).id, models.DEFAULT_EFFORT);
  assert.equal(models.resolveEffort(null).id, models.DEFAULT_EFFORT);
});

test("exactly one effort level is the default, and it is one of the five", () => {
  const list = models.listEfforts();
  assert.equal(list.filter((e) => e.default).length, 1);
  assert.ok(list.some((e) => e.id === models.DEFAULT_EFFORT));
});

/* ---------- routing ---------- */

test("content work routes to Sage when she is on duty", () => inAccount(() => {
  employees.updateEmployee("social", { enabled: true });
  const r = router.route("Draft a post about hot water servicing");
  assert.equal(r.employee, "social");
  assert.ok(r.why, "the decision is always explained");
}));

test("a paused employee is never routed to — the guard would only refuse it", () => inAccount(() => {
  employees.updateEmployee("social", { enabled: true });
  assert.equal(router.route("Draft a post for Instagram").employee, "social");

  employees.updateEmployee("social", { enabled: false });
  const r = router.route("Draft a post for Instagram");
  assert.equal(r.employee, null, "falls back to the whole team");
  assert.match(r.why, /paused/i, "and says why");
}));

test("an autonomy ceiling is not a wall — an assisted employee still gets the work", () => inAccount(() => {
  // assisted means prepare-and-ask, which is the point of them. Treating it
  // as a block would route almost nothing, since assisted is the default.
  employees.updateEmployee("social", { enabled: true, mode: "assisted" });
  assert.equal(router.route("Write me a post").employee, "social");
}));

test("a tie goes to the whole team rather than a guess", () => inAccount(() => {
  // the receptionist and the sales agent hold identical toolboxes, so a
  // booking genuinely cannot be attributed from the words alone
  employees.updateEmployee("receptionist", { enabled: true });
  employees.updateEmployee("sales", { enabled: true });
  const r = router.route("Book Jane in for Tuesday at 2pm");
  assert.equal(r.employee, null);
  assert.match(r.why, /more than one/i);
}));

test("a vague message is not routed anywhere", () => inAccount(() => {
  for (const msg of ["hello", "how is the business going?", ""]) {
    assert.equal(router.route(msg).employee, null, JSON.stringify(msg));
  }
}));

test("routing follows the roster, so a tool moving moves the routing with it", () => inAccount(() => {
  // Indi owns the website tools; nobody else does. Switching her on and off
  // is the whole difference between attributed and unattributed.
  employees.updateEmployee("web", { enabled: true });
  assert.equal(router.route("Rewrite the landing page copy").employee, "web");
  employees.updateEmployee("web", { enabled: false });
  assert.equal(router.route("Rewrite the landing page copy").employee, null);
}));
