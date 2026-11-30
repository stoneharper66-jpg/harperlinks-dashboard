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

test("the picker gives a label for each trade", () => {
  const list = niches.list();
  assert.ok(list.length >= 5);
  list.forEach((n) => {
    assert.ok(n.id && n.label, "every option needs an id and a label");
  });
});
