// The activity log is the business's own history, and it is a 500-entry ring
// buffer. Anything machine-generated that can fire in a loop will empty it.
// That is not hypothetical: on 2026-12-05 the crash handler turned the HQ
// account's entire log into 500 identical "Server error — write EPIPE" lines
// written inside 670ms, evicting every lead, post and appointment event it
// held. These tests are the wall for that.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-activity-"));

const store = require("../src/store");
const tenant = require("../src/tenant");

function inAccount(id, fn) {
  return tenant.run(id, fn);
}

test("a crash loop costs one entry, not the whole history", () => {
  inAccount("loop-test", () => {
    store.logActivity("lead", "Terry enquired about a booking");
    store.logActivity("published", "Posted to Instagram");

    for (let i = 0; i < 600; i++) {
      store.logActivityThrottled("system", "Server error — write EPIPE");
    }

    const log = store.getActivity();
    const errors = log.filter((e) => e.message.includes("EPIPE"));
    assert.equal(errors.length, 1, "600 identical crashes should leave one line, not 600");

    const business = log.filter((e) => e.type === "lead" || e.type === "published");
    assert.equal(business.length, 2,
      "the business's own history must survive a crash loop — this is the bug that lost it");
  });
});

test("the same error logs again once the window passes", () => {
  inAccount("window-test", () => {
    // Time is injected, not waited out. Reading the real clock between the
    // first two calls made this flaky: a GC pause longer than the window was
    // enough for the repeat to look like a legitimately later error.
    let now = Date.now();
    const clock = () => now;
    const diskFull = () => store.logActivityThrottled("system", "disk full", null, 50, clock);

    assert.equal(diskFull(), true, "first one writes");
    assert.equal(diskFull(), false, "immediate repeat is dropped");
    now += 51;
    assert.equal(diskFull(), true,
      "an error still happening an hour later must still be visible");
  });
});

test("different errors are not collapsed into each other", () => {
  inAccount("distinct-test", () => {
    store.logActivityThrottled("system", "write EPIPE");
    store.logActivityThrottled("system", "ECONNREFUSED talking to GoHighLevel");
    store.logActivityThrottled("system", "out of memory");
    const log = store.getActivity().filter((e) => e.type === "system");
    assert.equal(log.length, 3, "throttling must be per-message, or real problems hide behind the first one");
  });
});

test("throttling is per-account — one tenant's noise can't mute another's", () => {
  store.logActivityThrottled.length; // touch, keeps the intent obvious below
  inAccount("tenant-a", () => store.logActivityThrottled("system", "shared message text"));
  inAccount("tenant-b", () => store.logActivityThrottled("system", "shared message text"));

  const a = inAccount("tenant-a", () => store.getActivity().filter((e) => e.type === "system"));
  const b = inAccount("tenant-b", () => store.getActivity().filter((e) => e.type === "system"));
  assert.equal(a.length, 1, "tenant A should have its own copy");
  assert.equal(b.length, 1,
    "tenant B lost its entry to tenant A's throttle — the key must include the account");
});

test("the crash handler uses the throttled writer", () => {
  // server.js can't be required without booting a listener, so pin the call
  // site. If this moves back to logActivity the ring buffer is exposed again.
  const src = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  assert.match(
    src,
    /logActivityThrottled\("system", text\)/,
    "alertError must not write to the activity log unthrottled",
  );
});

test("logActivity itself is unchanged for real events", () => {
  inAccount("plain-test", () => {
    store.logActivity("lead", "Same name twice");
    store.logActivity("lead", "Same name twice");
    assert.equal(store.getActivity().length, 2,
      "two genuine identical events are two events — only machine noise is throttled");
  });
});
