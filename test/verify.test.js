const test = require("node:test");
const assert = require("node:assert");
const V = require("../src/verify");

test("phone numbers: Australian shapes become +61, junk is refused, blank is fine", () => {
  assert.equal(V.checkPhone("0412 345 678").e164, "+61412345678");
  assert.equal(V.checkPhone("+61 412 345 678").e164, "+61412345678");
  assert.equal(V.checkPhone("(08) 9123 4567").mobile, false);
  assert.equal(V.checkPhone("0412").ok, false);
  assert.equal(V.checkPhone("call me").ok, false);
  assert.deepEqual(V.checkPhone(""), { ok: true, phone: "", e164: "" });
});

test("emails: typos are caught with a fix, throwaway inboxes are refused", async () => {
  const typo = await V.checkEmail("bea@gmial.com");
  assert.equal(typo.ok, false);
  assert.equal(typo.suggest, "bea@gmail.com");
  assert.equal((await V.checkEmail("x@mailinator.com")).ok, false);
  assert.equal((await V.checkEmail("not-an-email")).ok, false);
  assert.equal((await V.checkEmail("Bea@X.test")).email, "bea@x.test");
});

test("codes: right code gives a token tied to that email; wrong ones run out", () => {
  V._reset();
  const code = V.issue("bea@x.test", "email");
  assert.equal(V.check("bea@x.test", "000000" === code ? "111111" : "000000").ok, false);
  const ok = V.check("bea@x.test", code);
  assert.equal(ok.ok, true);
  assert.ok(V.readToken(ok.token, "bea@x.test"));
  assert.equal(V.readToken(ok.token, "someone@else.test"), null);
  assert.equal(V.readToken(ok.token + "x", "bea@x.test"), null);
  assert.equal(V.check("bea@x.test", code).ok, false, "a code only works once");

  const c2 = V.issue("cal@x.test", "sms");
  for (let i = 0; i < 5; i++) V.check("cal@x.test", c2 === "123456" ? "654321" : "123456");
  assert.equal(V.check("cal@x.test", c2).ok, false, "locked after 5 wrong tries");
  assert.equal(V.canSend("cal@x.test").ok, false, "can't resend straight away");
});
