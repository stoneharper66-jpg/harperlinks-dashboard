// Sign-in, sessions and accounts.
//
// Passwords are scrypt-hashed (Node's built-in; never stored or logged in the
// clear). Sessions are HMAC-signed tokens in an HttpOnly cookie, so page
// scripts can't read them and nobody can forge one without the server secret.
// The secret is generated once on first boot and kept at data/session-secret
// so restarts don't log everyone out.
//
// Roles: "admin" (Stone — can create and manage customer accounts) and
// "customer" (sees only their own account's data).

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const store = require("./store");
const tenant = require("./tenant");

const SESSION_HOURS = 24 * 14; // two weeks
const COOKIE = "hl_sess";

// ---- the signing secret ---------------------------------------------------
const SECRET_FILE = path.join(store.ROOT_DIR, "session-secret");
let SECRET = null;
function secret() {
  if (SECRET) return SECRET;
  // SESSION_SECRET wins over the file. The file was once committed to a public
  // repo, which made every session forgeable; an env var is the rotation path
  // that doesn't depend on the filesystem surviving a deploy. Too-short is a
  // hard stop rather than a quiet fallback — a silent fallback would let you
  // believe you'd rotated when you hadn't.
  const fromEnv = String(process.env.SESSION_SECRET || "").trim();
  if (fromEnv) {
    if (fromEnv.length < 32) {
      throw new Error("SESSION_SECRET is set but shorter than 32 characters — refusing to sign sessions with it.");
    }
    SECRET = Buffer.from(fromEnv, "utf8");
    return SECRET;
  }
  try {
    SECRET = fs.readFileSync(SECRET_FILE);
    if (SECRET.length >= 32) return SECRET;
  } catch { /* first boot */ }
  SECRET = crypto.randomBytes(32);
  fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true });
  fs.writeFileSync(SECRET_FILE, SECRET, { mode: 0o600 });
  return SECRET;
}

// ---- password hashing ------------------------------------------------------
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return { salt, hash };
}
function checkPassword(password, salt, hash) {
  const candidate = crypto.scryptSync(String(password), salt, 64);
  const stored = Buffer.from(hash, "hex");
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}

// ---- users (global file, never inside an account folder) -------------------
function getUsers() {
  return store.getGlobal("users", []);
}
function saveUsers(users) {
  return store.saveGlobal("users", users);
}
function findByEmail(email) {
  const e = String(email || "").trim().toLowerCase();
  return getUsers().find((u) => u.email === e) || null;
}
function hasAdmin() {
  return getUsers().some((u) => u.role === "admin");
}

function createUser({ email, name, password, role, accountId }) {
  const users = getUsers();
  const e = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error("That email doesn't look right.");
  if (users.some((u) => u.email === e)) throw new Error("There's already an account with that email.");
  if (String(password || "").length < 8) throw new Error("Password needs at least 8 characters.");
  if (!tenant.isValidId(accountId)) throw new Error("Bad account id.");
  const { salt, hash } = hashPassword(password);
  const user = {
    id: store.newId("usr"),
    email: e,
    name: String(name || "").trim() || e.split("@")[0],
    salt, hash,
    role: role === "admin" ? "admin" : "customer",
    accountId,
    disabled: false,
    tokenVersion: 0,
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  saveUsers(users);
  return publicUser(user);
}

function setPassword(userId, newPassword) {
  if (String(newPassword || "").length < 8) throw new Error("Password needs at least 8 characters.");
  const users = getUsers();
  const u = users.find((x) => x.id === userId);
  if (!u) throw new Error("No such user.");
  const { salt, hash } = hashPassword(newPassword);
  u.salt = salt; u.hash = hash;
  // Every session signed before this moment stops working (readToken checks it).
  u.tokenVersion = (Number(u.tokenVersion) || 0) + 1;
  saveUsers(users);
}

// Sign a user out everywhere without changing their password.
function revokeSessions(userId) {
  const users = getUsers();
  const u = users.find((x) => x.id === userId);
  if (!u) throw new Error("No such user.");
  u.tokenVersion = (Number(u.tokenVersion) || 0) + 1;
  saveUsers(users);
}

function setDisabled(userId, disabled) {
  const users = getUsers();
  const u = users.find((x) => x.id === userId);
  if (!u) throw new Error("No such user.");
  if (u.role === "admin") throw new Error("Admins can't be disabled from here.");
  u.disabled = !!disabled;
  saveUsers(users);
  return publicUser(u);
}

// Which Stripe customer this account is. Written once, when a paid claim
// becomes an account, and it is how every later Stripe event finds its way
// back here. Nothing wrote it before, so the one branch that needed it —
// "this subscription was cancelled" — never matched anybody.
function setStripeCustomer(userId, customerId) {
  const id = String(customerId || "").trim();
  if (!id) return null;
  const users = getUsers();
  const u = users.find((x) => x.id === userId);
  if (!u) throw new Error("No such user.");
  // An id belongs to one account. Overwriting would hand another customer's
  // billing events to this account.
  if (u.stripeCustomerId && u.stripeCustomerId !== id) {
    throw new Error("That account is already linked to a different Stripe customer.");
  }
  u.stripeCustomerId = id;
  saveUsers(users);
  return publicUser(u);
}

// A real Stripe payment arrived for this account. HQ revenue counts only these,
// never the plan's list price, so the numbers are never made up.
function recordPayment(userId, aud, invoiceId) {
  const users = getUsers();
  const u = users.find((x) => x.id === userId);
  if (!u) return null;
  const amt = Math.round(Number(aud) * 100) / 100;
  // Every payment, once per invoice, so HQ can add up what they've paid us.
  u.payments = u.payments || (u.lastPaidAt ? [{ at: u.lastPaidAt, aud: Number(u.lastPaidAUD) || 0 }] : []);
  if (invoiceId && u.payments.some((p) => p.invoice === invoiceId)) return publicUser(u);
  u.payments.push({ at: new Date().toISOString(), aud: amt, invoice: invoiceId || null });
  u.lastPaidAt = new Date().toISOString();
  u.lastPaidAUD = amt;
  saveUsers(users);
  return publicUser(u);
}

// ---- forgotten passwords ---------------------------------------------------
// A reset link carries a long random token. We only ever store its HASH, so a
// leaked data file can't be used to reset anyone's password. Tokens are
// single-use and expire after an hour.
const RESET_TTL_MS = 60 * 60 * 1000;

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

/**
 * Begin a reset for an email. Returns { token, user } when the email matches a
 * real account, or null when it doesn't — the caller answers identically either
 * way, so this endpoint can't be used to discover who has an account.
 */
function startReset(email) {
  const u = findByEmail(email);
  if (!u || u.disabled) return null;
  const token = crypto.randomBytes(32).toString("base64url");
  const resets = store.getGlobal("password-resets", []).filter((r) => r.userId !== u.id && r.expires > Date.now());
  resets.push({ userId: u.id, tokenHash: hashToken(token), expires: Date.now() + RESET_TTL_MS });
  store.saveGlobal("password-resets", resets);
  return { token, user: u };
}

/** Finish a reset: check the token, set the new password, burn the token. */
function completeReset(token, newPassword) {
  if (String(newPassword || "").length < 8) throw new Error("Password needs at least 8 characters.");
  const th = hashToken(token);
  const resets = store.getGlobal("password-resets", []);
  const rec = resets.find((r) => r.tokenHash === th);
  if (!rec || rec.expires < Date.now()) throw new Error("That reset link has expired — request a new one.");
  const users = getUsers();
  const u = users.find((x) => x.id === rec.userId);
  if (!u) throw new Error("That account no longer exists.");
  const { salt, hash } = hashPassword(newPassword);
  // A reset never re-enables a disabled account — that is an admin decision,
  // and startReset already refuses disabled users. It does sign out every
  // existing session, which is the point of resetting after a compromise.
  u.salt = salt; u.hash = hash;
  u.tokenVersion = (Number(u.tokenVersion) || 0) + 1;
  saveUsers(users);
  store.saveGlobal("password-resets", resets.filter((r) => r.userId !== rec.userId)); // single use
  return publicUser(u);
}

/* Activation: the customer pressed "Activate" on the welcome screen after
   paying. Until then they get a nudge email every 3 days (max 3). */
function markActivated(userId) {
  const users = getUsers();
  const u = users.find((x) => x.id === userId);
  if (!u) throw new Error("No such user.");
  if (!u.activatedAt) { u.activatedAt = new Date().toISOString(); saveUsers(users); }
  return publicUser(u);
}
function noteActivationNudge(userId) {
  const users = getUsers();
  const u = users.find((x) => x.id === userId);
  if (!u) return;
  u.activationNudges = (u.activationNudges || 0) + 1;
  u.lastActivationNudgeAt = new Date().toISOString();
  saveUsers(users);
}

// What the browser is allowed to know about a user — no salt, no hash.
function publicUser(u) {
  return {
    id: u.id, email: u.email, name: u.name, role: u.role, accountId: u.accountId,
    disabled: !!u.disabled, createdAt: u.createdAt,
    // owner = the account's own login (or HQ); staff / viewer = people they added
    teamRole: u.ownerId ? (TEAM_ROLES.includes(u.teamRole) ? u.teamRole : "viewer") : "owner",
    ownerId: u.ownerId || null,
    activatedAt: u.activatedAt || null,
    // The catalog's default, not a second opinion. These disagreed:
    // publicUser said "professional" and every credit calculation said
    // DEFAULT_PLAN, so an account created without a plan showed Professional
    // in the UI while being allowanced and priced as Starter.
    plan: u.plan || require("./credits/catalog").DEFAULT_PLAN,
    planStatus: u.planStatus || "trial",
    lastPaidAt: u.lastPaidAt || null, lastPaidAUD: u.lastPaidAUD || 0,
    payments: u.payments || (u.lastPaidAt ? [{ at: u.lastPaidAt, aud: Number(u.lastPaidAUD) || 0 }] : []),
  };
}

// The plan list lives in the credit catalog — one source of truth, so adding
// a plan there doesn't silently fail validation here.
const PLANS = require("./credits/catalog").PLAN_IDS;
const PLAN_STATUSES = ["trial", "active", "paused", "cancelled"];
function setPlan(userId, { plan, planStatus }) {
  const users = getUsers();
  const u = users.find((x) => x.id === userId);
  if (!u) throw new Error("No such user.");
  if (u.role === "admin") throw new Error("Admins don't have subscriptions.");
  if (plan !== undefined) {
    if (!PLANS.includes(plan)) throw new Error(`Plan must be one of: ${PLANS.join(", ")}.`);
    u.plan = plan;
  }
  if (planStatus !== undefined) {
    if (!PLAN_STATUSES.includes(planStatus)) throw new Error("Status must be trial, active, paused or cancelled.");
    u.planStatus = planStatus;
  }
  saveUsers(users);
  return publicUser(u);
}

// ---- sessions ---------------------------------------------------------------
function sign(data) {
  return crypto.createHmac("sha256", secret()).update(data).digest("base64url");
}
function makeToken(userId, opts = {}) {
  const hours = opts.hours || SESSION_HOURS;
  const data = { uid: userId, exp: Date.now() + hours * 3600 * 1000 };
  // "tv" = the user's tokenVersion when signed. Bumped on password change or
  // reset, which revokes every older session at once.
  const owner = getUsers().find((x) => x.id === userId);
  data.tv = owner ? (Number(owner.tokenVersion) || 0) : 0;
  // "act" = an admin working inside a customer's account. The admin stays the
  // authenticated principal; the customer id rides along in the signed token.
  if (opts.actAs) data.act = opts.actAs;
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}
function readToken(token) {
  if (!token || token.indexOf(".") < 0) return null;
  const [payload, mac] = token.split(".");
  const expect = sign(payload);
  const got = Buffer.from(mac || "", "utf8");
  const want = Buffer.from(expect, "utf8");
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.uid || Date.now() > data.exp) return null;
    // A missing user is refused by contextFromRequest; here only a stale
    // version matters.
    const u = getUsers().find((x) => x.id === data.uid);
    if (u && (Number(data.tv) || 0) !== (Number(u.tokenVersion) || 0)) return null;
    return data;
  } catch {
    return null;
  }
}

// Secure flag goes on automatically when the request arrived over HTTPS
// (directly or via the host's proxy) — so cookies can't leak over plain http
// in production, while localhost development keeps working.
function isSecure(req) {
  return !!(req && (req.secure || String(req.headers["x-forwarded-proto"] || "").split(",")[0] === "https"));
}
function cookieFor(token, req) {
  // HttpOnly: page scripts can't read it. SameSite=Lax: other sites can't ride it.
  const maxAge = SESSION_HOURS * 3600;
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isSecure(req) ? "; Secure" : ""}`;
}
function clearCookie(req) {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isSecure(req) ? "; Secure" : ""}`;
}

// Who is this request? Returns { user, impersonator } — `user` is whose
// account context applies; `impersonator` is set when a HarperLinks admin is
// working inside a customer's account. The admin's role is re-checked on
// every request, so a demoted or disabled admin loses access instantly.
function contextFromRequest(req) {
  const raw = String(req.headers.cookie || "");
  const m = raw.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  const data = m && readToken(m[1]);
  if (!data) return null;
  const users = getUsers();
  const u = users.find((x) => x.id === data.uid);
  if (!u || u.disabled) return null;
  if (data.act && u.role === "admin") {
    const target = users.find((x) => x.id === data.act);
    if (target && !target.disabled && target.role !== "admin") {
      return { user: target, impersonator: u };
    }
    // target vanished or got disabled mid-session — fall back to plain admin
  }
  if (u.ownerId) {
    const m = asMember(u, users);
    return m ? { user: m, impersonator: null } : null;
  }
  return { user: u, impersonator: null };
}
function userFromRequest(req) {
  const ctx = contextFromRequest(req);
  return ctx ? ctx.user : null;
}

function login(email, password) {
  const u = findByEmail(email);
  // Hash something even when the user doesn't exist, so a wrong email and a
  // wrong password take the same time to answer.
  if (!u) { hashPassword(String(password || "x")); return null; }
  if (u.disabled) return null;
  if (u.ownerId) { const o = getUsers().find((x) => x.id === u.ownerId); if (!o || o.disabled) return null; }
  if (!checkPassword(password, u.salt, u.hash)) return null;
  return u;
}

// ---- team members: extra logins inside one customer account ---------------
// A member is an ordinary user with ownerId (the account's own login) and a
// teamRole. They sign in with their own email + password, work inside the
// owner's account, and borrow the owner's plan (they never pay themselves).
const TEAM_ROLES = ["owner", "staff", "viewer"];
function ownerOf(accountId) {
  return getUsers().find((u) => u.accountId === accountId && u.role !== "admin" && !u.ownerId) || null;
}
function isMember(u) { return !!(u && u.ownerId); }
function membersOf(accountId) {
  return getUsers().filter((u) => u.accountId === accountId && u.role !== "admin").map(publicUser);
}
function addMember({ accountId, ownerId, name, email, password, teamRole }) {
  if (!TEAM_ROLES.includes(teamRole)) throw new Error("Pick what they can do: Owner, Staff or View only.");
  const pub = createUser({ email, name, password, role: "customer", accountId });
  const users = getUsers();
  const u = users.find((x) => x.id === pub.id);
  u.ownerId = ownerId;
  u.teamRole = teamRole;
  u.activatedAt = new Date().toISOString();   // members never see the owner's activate screen
  saveUsers(users);
  return publicUser(u);
}
function memberIn(accountId, id) {
  const users = getUsers();
  const u = users.find((x) => x.id === id);
  if (!u || u.accountId !== accountId || u.role === "admin") throw new Error("That person isn't on this team.");
  if (!u.ownerId) throw new Error("The account owner can't be changed or removed here.");
  return { users, u };
}
function setTeamRole(accountId, id, teamRole) {
  if (!TEAM_ROLES.includes(teamRole)) throw new Error("Pick what they can do: Owner, Staff or View only.");
  const { users, u } = memberIn(accountId, id);
  u.teamRole = teamRole;
  u.tokenVersion = (Number(u.tokenVersion) || 0) + 1;   // new rights apply on their next sign-in
  saveUsers(users);
  return publicUser(u);
}
function removeMember(accountId, id) {
  const { users, u } = memberIn(accountId, id);
  saveUsers(users.filter((x) => x.id !== u.id));
  return { ok: true };
}
// What a member works as: themselves, carrying the owner's plan.
function asMember(u, users) {
  if (!u || !u.ownerId) return u;
  const o = (users || getUsers()).find((x) => x.id === u.ownerId);
  if (!o || o.disabled) return null;
  return Object.assign({}, u, {
    plan: o.plan, planStatus: o.planStatus, activatedAt: u.activatedAt || o.activatedAt,
    stripeCustomerId: undefined,
  });
}

module.exports = {
  TEAM_ROLES, ownerOf, isMember, membersOf, addMember, setTeamRole, removeMember,
  secret,
  COOKIE,
  hasAdmin, createUser, setPassword, revokeSessions, setDisabled, setPlan, setStripeCustomer, recordPayment, publicUser,
  startReset, completeReset,
  getUsers, findByEmail,
  markActivated, noteActivationNudge,
  login, makeToken, readToken, cookieFor, clearCookie, userFromRequest, contextFromRequest,
};
