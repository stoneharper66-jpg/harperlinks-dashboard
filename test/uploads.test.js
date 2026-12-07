/* Attachments. Most of these are about the two ways an upload box goes
   wrong: letting through something that isn't what it claims to be, and
   letting one account reach another's files. */
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-up-"));
// A small account cap so the eviction tests don't have to write 150MB to
// prove eviction works. Set before the module is required.
process.env.UPLOAD_ACCOUNT_CAP_BYTES = String(3 * 1024 * 1024);

const tenant = require("../src/tenant");
const uploads = require("../src/uploads");
const store = require("../src/store");

/* Real signatures, so these exercise the sniffing rather than a stub. */
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 7),
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 3)]);
const GIF = Buffer.concat([Buffer.from("GIF89a", "latin1"), Buffer.alloc(64, 1)]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF", "latin1"), Buffer.alloc(4, 0), Buffer.from("WEBP", "latin1"),
  Buffer.alloc(64, 2),
]);

let seq = 0;
const inAccount = (fn) => tenant.run("up-" + ++seq, fn);

/* ---- what gets in ---- */

test("the four formats the model can actually read are accepted", () => {
  inAccount(() => {
    const got = [
      ["png", PNG, "image/png"], ["jpeg", JPEG, "image/jpeg"],
      ["gif", GIF, "image/gif"], ["webp", WEBP, "image/webp"],
    ].map(([label, buf, mime]) => {
      const out = uploads.save(buf, label + ".bin");
      assert.equal(out.mime, mime, label + " must be recognised by its bytes");
      return out.id;
    });
    assert.equal(new Set(got).size, 4, "each upload gets its own id");
  });
});

test("the bytes decide, not the filename or the header", () => {
  inAccount(() => {
    // the classic: an executable called .png
    const exe = Buffer.concat([Buffer.from("MZ", "latin1"), Buffer.alloc(64, 0)]);
    assert.throws(() => uploads.save(exe, "totally-a-photo.png"), /JPEG, PNG, GIF or WebP/);
    // and a text file, which is the accidental version of the same thing
    assert.throws(() => uploads.save(Buffer.from("just some text here padded out"), "a.png"),
      /JPEG, PNG, GIF or WebP/);
  });
});

test("empty and oversized are refused with a reason a person can act on", () => {
  inAccount(() => {
    assert.throws(() => uploads.save(Buffer.alloc(0), "x.png"), /empty/i);
    const huge = Buffer.concat([PNG, Buffer.alloc(uploads.MAX_BYTES + 1, 9)]);
    assert.throws(() => uploads.save(huge, "big.png"), /under \d+MB/);
  });
});

test("a truncated file that only looks like a header is refused", () => {
  inAccount(() => {
    // 4 bytes of PNG signature and nothing else — sniff needs 12 to be sure
    assert.throws(() => uploads.save(Buffer.from([0x89, 0x50, 0x4e, 0x47]), "t.png"),
      /JPEG, PNG, GIF or WebP/);
  });
});

/* ---- reading back ---- */

test("an upload reads back byte for byte", () => {
  inAccount(() => {
    const { id } = uploads.save(PNG, "shot.png");
    const got = uploads.read(id);
    assert.ok(got, "it must be findable");
    assert.deepEqual(got.buf, PNG);
    assert.equal(got.row.mime, "image/png");
  });
});

test("an id from another account is simply not found", () => {
  let theirs;
  tenant.run("up-a", () => { theirs = uploads.save(PNG, "private.png").id; });
  tenant.run("up-b", () => {
    assert.equal(uploads.read(theirs), null, "one account must not read another's file");
    assert.equal(uploads.find(theirs), null);
    assert.deepEqual(uploads.blocksFor([theirs]), [], "and it must not reach the model either");
  });
  // still there for its owner
  tenant.run("up-a", () => assert.ok(uploads.read(theirs)));
});

test("a made-up id is ignored rather than throwing", () => {
  inAccount(() => {
    assert.equal(uploads.read("up_nope"), null);
    assert.deepEqual(uploads.blocksFor(["up_nope"]), []);
    assert.deepEqual(uploads.describe(["up_nope"]), []);
  });
});

/* ---- what the model is handed ---- */

test("blocks are shaped the way the API expects, image first", () => {
  inAccount(() => {
    const a = uploads.save(PNG, "a.png").id;
    const blocks = uploads.blocksFor([a]);
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0].type, "image");
    assert.equal(blocks[0].source.type, "base64");
    assert.equal(blocks[0].source.media_type, "image/png");
    assert.equal(blocks[0].source.data, PNG.toString("base64"),
      "the model must get the real bytes, not a path");
  });
});

test("a turn cannot smuggle in more images than the cap", () => {
  inAccount(() => {
    const ids = [];
    for (let i = 0; i < uploads.MAX_PER_MESSAGE + 3; i++) ids.push(uploads.save(PNG, i + ".png").id);
    assert.equal(uploads.blocksFor(ids).length, uploads.MAX_PER_MESSAGE);
    assert.equal(uploads.describe(ids).length, uploads.MAX_PER_MESSAGE);
  });
});

test("no attachments means no blocks, not an empty image", () => {
  inAccount(() => {
    assert.deepEqual(uploads.blocksFor(undefined), []);
    assert.deepEqual(uploads.blocksFor([]), []);
    assert.deepEqual(uploads.blocksFor(null), []);
  });
});

/* ---- bounded ---- */

test("the account cap evicts the oldest rather than growing forever", () => {
  inAccount(() => {
    // a file a quarter of the cap, uploaded eight times
    const big = Buffer.concat([PNG, Buffer.alloc(Math.floor(uploads.MAX_ACCOUNT_BYTES / 4), 5)]);
    const ids = [];
    for (let i = 0; i < 8; i++) ids.push(uploads.save(big, i + ".png").id);

    const rows = store.getCol("uploads", []);
    const total = rows.reduce((n, r) => n + r.bytes, 0);
    assert.ok(total <= uploads.MAX_ACCOUNT_BYTES,
      "the account must stay under its ceiling, was " + total);
    assert.ok(rows.length < 8, "something has to have been evicted");
    assert.equal(uploads.read(ids[ids.length - 1]) !== null, true, "the newest survives");
    assert.equal(uploads.read(ids[0]), null, "the oldest is the one that goes");
  });
});

test("an evicted file is deleted from disk, not just de-indexed", () => {
  inAccount(() => {
    const big = Buffer.concat([PNG, Buffer.alloc(Math.floor(uploads.MAX_ACCOUNT_BYTES / 4), 5)]);
    const first = uploads.save(big, "first.png").id;
    const firstPath = path.join(store.accountDir(), "uploads", first + ".png");
    assert.ok(fs.existsSync(firstPath));
    for (let i = 0; i < 6; i++) uploads.save(big, i + ".png");
    assert.equal(fs.existsSync(firstPath), false,
      "evicting from the index while leaving the bytes would fill the disk anyway");
  });
});

/* ---- the filename is a label, never a path ---- */

test("a filename cannot steer where the file lands", () => {
  inAccount(() => {
    const out = uploads.save(PNG, "../../../../etc/passwd");
    const row = store.getCol("uploads", []).find((r) => r.id === out.id);
    assert.ok(/^up_[a-z0-9]+\.png$/.test(row.file),
      "the stored filename is generated, not taken from the caller: " + row.file);
    const onDisk = path.join(store.accountDir(), "uploads", row.file);
    assert.ok(fs.existsSync(onDisk), "and it lands inside the account's own directory");
  });
});
