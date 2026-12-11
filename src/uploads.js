/* Image attachments for chat.
 *
 * The chat pipeline was text-only, so this is the whole path: accept bytes,
 * prove they are actually an image, keep them inside the account's own
 * directory, and hand them to the model as vision blocks.
 *
 * Three rules it is built around:
 *
 *   1. TRUST THE BYTES, NOT THE HEADER. Content-Type is whatever the caller
 *      typed. Every file is identified by its magic bytes and anything that
 *      isn't one of the four formats the Anthropic API accepts is refused —
 *      so a .exe renamed to .png never reaches disk, and the model is never
 *      sent a media_type that doesn't match its own content.
 *   2. ACCOUNT-SCOPED, like everything else in store.js. The path is built
 *      from tenant.current(), and a read checks the id belongs to this
 *      account before it opens anything. An id is unguessable, but "hard to
 *      guess" is not an access control.
 *   3. BOUNDED. Per-file, per-message and per-account caps, and the oldest
 *      go when the account cap is reached. An upload box with no ceiling is
 *      a way to fill a disk.
 */
const fs = require("fs");
const path = require("path");
const store = require("./store");

const MAX_BYTES = 6 * 1024 * 1024;       // one image
const MAX_PER_MESSAGE = 4;                // what one turn may carry
/* How much of the disk one account's attachments may hold before the oldest
   start going. An operator knob because the right number depends entirely on
   the volume it is deployed to — 150MB is right for a box running a handful
   of businesses and wrong for both a 10GB VPS and a 2TB one. */
const MAX_ACCOUNT_BYTES = Number(process.env.UPLOAD_ACCOUNT_CAP_BYTES) || 150 * 1024 * 1024;

/* The four the Anthropic API accepts, identified by signature. GIF and WEBP
   need a second check further into the header, which is why this is a
   function per format rather than a prefix table. */
const KINDS = [
  { mime: "image/jpeg", ext: "jpg",  is: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png",  ext: "png",  is: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: "image/gif",  ext: "gif",  is: (b) => b.slice(0, 6).toString("latin1").match(/^GIF8[79]a$/) },
  { mime: "application/pdf", ext: "pdf", is: (b) => b.slice(0, 5).toString("latin1") === "%PDF-" },
  {
    mime: "image/webp", ext: "webp",
    is: (b) => b.slice(0, 4).toString("latin1") === "RIFF" && b.slice(8, 12).toString("latin1") === "WEBP",
  },
];

function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  return KINDS.find((k) => { try { return !!k.is(buf); } catch { return false; } }) || null;
}

function dir() {
  return path.join(store.accountDir(), "uploads");
}

function index() { return store.getCol("uploads", []); }
function saveIndex(rows) { return store.saveCol("uploads", rows); }

/* Oldest first, until the account is back under its ceiling. Called on every
   write so the cap can't be walked past by uploading faster than a sweep. */
function prune(rows) {
  let total = rows.reduce((n, r) => n + (r.bytes || 0), 0);
  const kept = rows.slice();
  while (total > MAX_ACCOUNT_BYTES && kept.length > 1) {
    const gone = kept.shift();
    total -= gone.bytes || 0;
    try { fs.unlinkSync(path.join(dir(), gone.file)); } catch { /* already gone */ }
  }
  return kept;
}

/**
 * Store one image. `buf` is the raw body; `name` is only ever used as a
 * label. Throws with a message the route turns into a 400.
 */
function save(buf, name) {
  if (!buf || !buf.length) throw new Error("That file was empty.");
  if (buf.length > MAX_BYTES) {
    throw new Error("Images need to be under " + Math.round(MAX_BYTES / 1024 / 1024) + "MB.");
  }
  const kind = sniff(buf);
  if (!kind) throw new Error("That doesn't look like a JPEG, PNG, GIF or WebP photo, or a PDF.");

  const id = store.newId("up");
  const file = id + "." + kind.ext;
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(path.join(dir(), file), buf);

  const row = {
    id, file, mime: kind.mime, bytes: buf.length,
    // the caller's filename is display-only and never touches the path
    name: String(name || "image").slice(0, 120),
    at: new Date().toISOString(),
  };
  saveIndex(prune(index().concat([row])));
  return { id: row.id, mime: row.mime, bytes: row.bytes, name: row.name };
}

/** The stored row for an id, or null — scoped to the calling account. */
function find(id) {
  return index().find((r) => r.id === id) || null;
}

/** The bytes for an id, or null. */
function read(id) {
  const row = find(id);
  if (!row) return null;
  const p = path.join(dir(), row.file);
  // belt and braces: the filename is ours, but never let one escape the dir
  if (!p.startsWith(dir() + path.sep)) return null;
  try { return { row, buf: fs.readFileSync(p) }; } catch { return null; }
}

/**
 * Turn a list of ids into Anthropic image blocks, skipping anything that
 * isn't ours. Returns [] when nothing resolves, so a stale id degrades to a
 * text-only turn instead of erroring the whole message.
 */
function blocksFor(ids) {
  if (!Array.isArray(ids) || !ids.length) return [];
  return ids.slice(0, MAX_PER_MESSAGE).map((id) => {
    const got = read(id);
    if (!got) return null;
    // PDFs go as a document block: the model reads the pages themselves
    return {
      type: got.row.mime === "application/pdf" ? "document" : "image",
      source: { type: "base64", media_type: got.row.mime, data: got.buf.toString("base64") },
    };
  }).filter(Boolean);
}

/** What the ids actually are, for the activity log and the demo reply. */
function describe(ids) {
  if (!Array.isArray(ids) || !ids.length) return [];
  return ids.slice(0, MAX_PER_MESSAGE).map((id) => find(id)).filter(Boolean)
    .map((r) => ({ id: r.id, name: r.name, mime: r.mime, bytes: r.bytes }));
}

module.exports = {
  save, find, read, blocksFor, describe,
  MAX_BYTES, MAX_PER_MESSAGE, MAX_ACCOUNT_BYTES,
};
