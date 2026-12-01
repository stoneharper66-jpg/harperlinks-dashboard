// A plumber doesn't have "leads in a pipeline", he has jobs he's quoted.
// Showing every trade the same CRM vocabulary is the fastest way to look
// like software built by someone who's never run their business.
//
// The rule these tests protect: only the WORDS change. Lead statuses keep
// their stored ids, so switching trade re-labels the board and never
// rewrites a record.

const { test } = require("node:test");
const assert = require("node:assert");
const niches = require("../src/niches");

const STORED_STATUSES = ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"];

test("every trade can label every stored status", () => {
  for (const { id } of niches.list()) {
    const n = niches.niche(id);
    for (const status of STORED_STATUSES) {
      assert.ok(n.stages[status], `${id} has no label for "${status}"`);
    }
    assert.deepEqual(Object.keys(n.stages).sort(), [...STORED_STATUSES].sort(),
      `${id} invents or drops a status — the board is driven by the stored ids`);
  }
});

test("every trade has the full set of words, inheriting what it doesn't override", () => {
  const generic = Object.keys(niches.GENERIC.words);
  for (const { id } of niches.list()) {
    const n = niches.niche(id);
    for (const key of generic) {
      assert.ok(n.words[key], `${id} is missing the word "${key}"`);
    }
  }
});

test("the trades actually differ — this isn't a no-op dressed as a feature", () => {
  const trades = niches.niche("trades");
  const beauty = niches.niche("beauty");
  assert.equal(trades.words.customers, "Jobs");
  assert.equal(beauty.words.customers, "Clients");
  assert.equal(trades.stages.proposal, "Quoted");
  assert.equal(beauty.stages.won, "Booked");
  assert.notDeepEqual(trades.suggestions, beauty.suggestions);
});

test("an unknown or missing trade falls back to plain English, never to a blank", () => {
  for (const bad of [undefined, null, "", "not-a-trade", 42]) {
    const n = niches.niche(bad);
    assert.equal(n.id, "generic");
    assert.equal(n.words.customers, "Customers");
    assert.ok(n.suggestions.length);
  }
});

test("every trade offers suggestions, and they read like a person wrote them", () => {
  for (const { id } of niches.list()) {
    const n = niches.niche(id);
    assert.ok(n.suggestions.length >= 2, `${id} needs more than one prompt`);
    n.suggestions.forEach((sg) => {
      assert.ok(sg.length > 12 && sg.length < 90, `${id}: "${sg}" is the wrong length for a chip`);
      assert.ok(!/lead|CRM|pipeline/i.test(sg) || id === "generic",
        `${id}: "${sg}" still uses our vocabulary, not theirs`);
    });
  }
});

// The Settings form's greyed-out examples were hardcoded plumbing for every
// trade: a reiki practitioner cataloguing her card decks was shown "Blocked
// drain callout", "$180", "Do you charge a call-out fee?" and a lead plumber
// named Terry. Same failure the words above exist to prevent, one page in.
const EXAMPLE_KEYS = ["description", "service", "hours", "faq", "staff", "locations", "voice"];
const PAIRS = ["service", "hours", "faq"];

test("every trade has a full set of form examples", () => {
  for (const { id } of niches.list()) {
    const ex = niches.niche(id).examples;
    for (const key of EXAMPLE_KEYS) {
      assert.ok(ex[key], `${id} has no example for "${key}"`);
    }
    // The two-column rows need both boxes filled or the second reads as broken.
    for (const key of PAIRS) {
      assert.ok(Array.isArray(ex[key]) && ex[key].length === 2 && ex[key].every(Boolean),
        `${id}'s "${key}" example must be a filled pair`);
    }
  }
});

test("only trades & home services is shown a plumber's examples", () => {
  const PLUMBING = /plumb|blocked drain|call-out fee|hot water/i;
  for (const { id } of niches.list()) {
    const blob = JSON.stringify(niches.niche(id).examples);
    if (id === "trades") {
      assert.match(blob, PLUMBING, "the trades examples should still be a plumber's");
      continue;
    }
    assert.ok(!PLUMBING.test(blob),
      `${id} is shown a plumber's examples — the bug this file exists to stop`);
  }
});

test("no two trades show identical examples", () => {
  const seen = new Map();
  for (const { id } of niches.list()) {
    const blob = JSON.stringify(niches.niche(id).examples);
    const clash = seen.get(blob);
    assert.ok(!clash, `${id} and ${clash} show the same examples — one is a copy-paste`);
    seen.set(blob, id);
  }
});

test("an unknown trade still gets usable examples, never blanks", () => {
  for (const bad of [undefined, null, "", "not-a-trade", 42]) {
    const ex = niches.niche(bad).examples;
    for (const key of EXAMPLE_KEYS) {
      assert.ok(ex[key], `a missing trade left "${key}" empty — the field would look broken`);
    }
  }
});

test("the picker gives a label for each trade", () => {
  const list = niches.list();
  assert.ok(list.length >= 5);
  list.forEach((n) => {
    assert.ok(n.id && n.label, "every option needs an id and a label");
  });
});
