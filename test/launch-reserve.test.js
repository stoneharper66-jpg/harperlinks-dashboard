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

test("only the claim's token can add business details; it comes back only until they're given", async () => {
  process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-reserve3-"));
  delete require.cache[require.resolve("../src/launch-offer")];
  Object.keys(require.cache).filter((k) => /src[\\/](store|tenant)/.test(k)).forEach((k) => delete require.cache[k]);
  const o = require("../src/launch-offer");
  const r = await o.reserve({ name: "Kim", email: "kim@x.test" });
  assert.ok(r.token && r.token.length >= 20);
  // Came back before describing the business: they can still finish step 2.
  const early = await o.reserve({ name: "Kim", email: "kim@x.test" });
  assert.strictEqual(early.token, r.token, "unfinished claim gets its token back");
  assert.ok(!early.detailsDone);
  assert.strictEqual(o.addDetails("not-the-token-at-all-xx", { company: "Nope" }), null);
  const saved = o.addDetails(r.token, { company: "Kim's Cafe", category: "Hospitality", description: "x".repeat(5000) });
  assert.strictEqual(saved.details.company, "Kim's Cafe");
  assert.strictEqual(saved.details.description.length, 600);
  const again = await o.reserve({ name: "Kim", email: "kim@x.test" });
  assert.ok(again.already);
  assert.ok(!again.token, "once described, a repeat claim never hands out the token");
  assert.ok(again.detailsDone);
});

test("every applicant gets their own client number, HL-001 upwards, never reused", async () => {
  process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-reserve4-"));
  delete require.cache[require.resolve("../src/launch-offer")];
  Object.keys(require.cache).filter((k) => /src[\\/](store|tenant)/.test(k)).forEach((k) => delete require.cache[k]);
  const o = require("../src/launch-offer");
  const det = { description: "We groom dogs in Fremantle", phone: "0400 000 000", website: "none yet", needs: ["Bookings", "Not a real option"] };
  const a = await o.reserve({ name: "A", email: "a@x.test", business: "A Co", details: det });
  const b = await o.reserve({ name: "B", email: "b@x.test", business: "B Co", details: det });
  assert.strictEqual(a.clientNo, "HL-001");
  assert.strictEqual(b.clientNo, "HL-002");
  assert.strictEqual((await o.reserve({ name: "A", email: "a@x.test" })).clientNo, "HL-001", "coming back keeps your number");
  const list = o.applicants();
  assert.deepStrictEqual(list.find((x) => x.clientNo === "HL-001").details.needs, ["Bookings"]);
  assert.strictEqual(list[0].status, "new");
  await o.updateApplicant("HL-002", { status: "contacted", note: "Called, keen" });
  assert.strictEqual(o.applicants().find((x) => x.clientNo === "HL-002").status, "contacted");
  await assert.rejects(o.updateApplicant("HL-002", { status: "nonsense" }));
  assert.ok(await o.removeApplicant("HL-002"));
  const c = await o.reserve({ name: "C", email: "c@x.test", business: "C Co", details: det });
  assert.strictEqual(c.clientNo, "HL-003", "a removed applicant's number is not handed out again");
  assert.strictEqual(o.publicStatus().offer.spotsLeft, 8, "removing someone gives their spot back");
});
