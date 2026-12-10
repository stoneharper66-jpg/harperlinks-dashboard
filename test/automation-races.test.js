const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-races-"));

const tenant = require("../src/tenant");
const store = require("../src/store");
const employees = require("../src/employees");
const ledger = require("../src/credits/ledger");
const events = require("../src/events");

// Automation steps await (the image maker, the credit ledger), so two events
// firing together overlap. Each used to write back the list it read before
// the wait, and whichever finished last erased the other's work: a drafted
// post vanished, a run disappeared from history.
function setup(acct) {
  tenant.run(acct, () => {
    ledger.grantBonus({ credits: 500, reason: "test", key: "test:" + acct });
    store.saveProfile({ name: "Acme Plumbing", configured: true });
    for (const e of employees.getEmployees()) employees.updateEmployee(e.id, { enabled: true });
    store.saveCol("workflows", [
      { id: "wf_win", name: "Win", trigger: "lead.won", enabled: true, runs: [],
        actions: [{ type: "draft_social_post" }, { type: "generate_image" }] },
      { id: "wf_site", name: "Site", trigger: "website.ingested", enabled: true, runs: [],
        actions: [{ type: "draft_social_post" }] },
      { id: "wf_book", name: "Book", trigger: "appointment.booked", enabled: true, runs: [],
        actions: [{ type: "create_followup" }] },
    ]);
  });
}

test("two automations firing together both keep their posts and their runs", async () => {
  setup("races");
  await tenant.run("races", () => Promise.all([
    events.emit("lead.won", { leadId: "lead_x", summary: "Tom Baker" }),
    events.emit("website.ingested", { summary: "knowledge base updated" }),
  ]));
  tenant.run("races", () => {
    const posts = store.getPosts();
    assert.equal(posts.length, 2, "both drafted posts survive");
    const win = posts.find((p) => p.createdBy === "workflow:Win");
    assert.ok(win && win.mediaId, "the image is attached to the win post");
    const wfs = store.getCol("workflows");
    assert.equal(wfs.find((w) => w.id === "wf_win").runs.length, 1);
    assert.equal(wfs.find((w) => w.id === "wf_site").runs.length, 1);
  });
});

test("a booking's follow-up step puts a task on the owner's list", async () => {
  setup("booking");
  await tenant.run("booking", () =>
    events.emit("appointment.booked", { appointmentId: "appt_1", summary: "Inspection for Jane" }));
  tenant.run("booking", () => {
    const run = store.getCol("workflows").find((w) => w.id === "wf_book").runs[0];
    assert.equal(run.results[0].ok, true, run.results[0].error || "");
    const tasks = store.getCol("tasks");
    assert.equal(tasks.length, 1);
    assert.match(tasks[0].what, /Inspection for Jane/);
  });
});
