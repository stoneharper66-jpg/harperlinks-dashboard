// Coming-soon reservations: each email takes one spot in the tier with room,
// the counter goes down honestly, and the 11th person lands in the 30% tier.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-reserve-"));
const offer = require("../src/launch-offer");

test("reservations fill the 10 founding spots, one per email", async () => {
  const first = await offer.reserve({ name: "A", email: "A@x.test" });
  assert.strictEqual(first.tier, "founding");
  assert.strictEqual(first.percent, 50);
  assert.strictEqual(first.spotsLeft, 9);

  const again = await offer.reserve({ name: "A", email: " a@x.test " });
  assert.ok(again.already, "same email again does not take a second spot");
  assert.strictEqual(offer.publicStatus().offer.spotsLeft, 9);

  for (let i = 2; i <= 10; i++) await offer.reserve({ name: "P" + i, email: `p${i}@x.test` });
  const st = offer.publicStatus().offer;
  assert.strictEqual(st.tier, "waitlist");
  assert.strictEqual(st.percent, 30);

  const eleventh = await offer.reserve({ name: "Late", email: "late@x.test" });
  assert.strictEqual(eleventh.tier, "waitlist");
  assert.strictEqual(eleventh.percent, 30);
});

test("ten people at once still only get ten founding spots", async () => {
  process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-reserve2-"));
  // fresh module state for a fresh data dir
  delete require.cache[require.resolve("../src/launch-offer")];
  Object.keys(require.cache).filter((k) => /src[\\/](store|tenant)/.test(k)).forEach((k) => delete require.cache[k]);
  const o = require("../src/launch-offer");
  const res = await Promise.all(Array.from({ length: 14 }, (_, i) => o.reserve({ name: "R", email: `r${i}@x.test` })));
  assert.strictEqual(res.filter((r) => r.tier === "founding").length, 10);
  assert.strictEqual(res.filter((r) => r.tier === "waitlist").length, 4);
});
