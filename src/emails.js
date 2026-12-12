/* Emails HQ sends to people by hand. Each builder returns
   { subject, text, html } so HQ can preview exactly what will go out. */
const notify = require("./notify");

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* "You're in": sent when HQ approves a launch-spot applicant. Nothing to do
   yet; it confirms their client number and launch price and says what
   happens next. `note` is an optional personal line from Stone or Terry. */
function acceptance({ name, clientNo, percent, business, note }) {
  const first = String(name || "").trim().split(/\s+/)[0] || "there";
  const biz = /^(https?:\/\/|www\.)/i.test(String(business || "").trim()) ? "" : String(business || "").trim();
  const F = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const pct = Number(percent) || 0;
  const msg = String(note || "").trim();
  const steps = [
    ["Your spot is locked in", `You're client ${clientNo}${pct ? `, with ${pct}% off for life` : ""}. Nothing to pay before launch.`],
    ["We get your team ready", biz ? `Your AI team starts learning about ${biz} so it's ready on day one.` : "Your AI team starts learning about your business so it's ready on day one."],
    ["Launch day", "We email you your login. You'll be one of the first in."],
  ];
  const stepRows = steps.map(([h, p], i) => `
    <tr>
      <td valign="top" style="width:30px;padding:0 12px 16px 0"><div style="width:26px;height:26px;line-height:26px;border-radius:50%;background:#2F6BFF;color:#FFFFFF;font-family:${F};font-size:13px;font-weight:700;text-align:center">${i + 1}</div></td>
      <td valign="top" style="padding:2px 0 16px;font-family:${F};text-align:left">
        <div style="font-size:15px;font-weight:600;color:#1D1D1F">${esc(h)}</div>
        <div style="font-size:14px;line-height:1.5;color:#6E6E73;margin-top:2px">${esc(p)}</div>
      </td>
    </tr>`).join("");
  const noteHtml = msg
    ? `<div style="margin:6px 0 4px;padding:16px 18px;border-radius:16px;background:#F5F5F7;text-align:left;font-family:${F}">
         <div style="font-size:15px;line-height:1.6;color:#1D1D1F;white-space:pre-line">${esc(msg)}</div>
         <div style="font-size:13px;color:#86868B;margin-top:8px">Stone &amp; Terry, HarperLinks</div>
       </div>`
    : "";
  const bodyHtml = `Your HarperLinks launch spot is confirmed.
    <div style="margin:20px auto 22px"><span style="display:inline-block;padding:8px 16px;border-radius:999px;background:#EEF3FF;color:#2F6BFF;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:17px;font-weight:700;letter-spacing:1px">${esc(clientNo)}</span>${pct ? `<span style="display:inline-block;margin-left:8px;padding:8px 14px;border-radius:999px;background:#E9F8EF;color:#1F8A55;font-family:${F};font-size:14px;font-weight:600">${pct}% off for life</span>` : ""}</div>
    <div style="border-top:1px solid #EFEFF2;margin:0 0 18px"></div>
    <div style="font-family:${F};font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#A1A1A6;text-align:left;margin-bottom:14px">What happens next</div>
    <table role="presentation" cellspacing="0" cellpadding="0" width="100%">${stepRows}</table>
    ${noteHtml}
    <div style="font-size:13.5px;color:#86868B;margin-top:14px">Questions? Email us at <a href="mailto:harperlinksteam@gmail.com" style="color:#2F6BFF;text-decoration:none">harperlinksteam@gmail.com</a></div>`;
  const html = notify.wrapHtml({ title: `You're in, ${esc(first)}.`, bodyHtml, preheader: `Your HarperLinks spot is confirmed: you're ${clientNo}.` });
  const text = [
    `You're in, ${first}.`, "",
    `Your HarperLinks launch spot is confirmed. You're client ${clientNo}${pct ? `, with ${pct}% off for life` : ""}.`, "",
    "What happens next:",
    ...steps.map(([h, p], i) => `${i + 1}. ${h}: ${p}`), "",
    ...(msg ? [msg, "Stone & Terry, HarperLinks", ""] : []),
    "Questions? Email us at harperlinksteam@gmail.com", "",
    "HarperLinks · harperlinks.com",
  ].join("\n");
  return { subject: `You're in: HarperLinks spot ${clientNo} confirmed`, text, html };
}

/* Harper's hello: sent automatically the moment someone applies, which is
   what moves them from New to Contacted in HQ. */
function welcome({ name, clientNo, percent, business }) {
  const first = String(name || "").trim().split(/\s+/)[0] || "there";
  const biz = /^(https?:\/\/|www\.)/i.test(String(business || "").trim()) ? "" : String(business || "").trim();
  const F = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const pct = Number(percent) || 0;
  const steps = [
    ["We look at your application", "Stone and Terry read every one" + (biz ? ", including " + biz : "") + ". Usually within a couple of days."],
    ["You get a \"You're in\" email", "That confirms your spot" + (pct ? " and your " + pct + "% off for life" : "") + "."],
    ["Launch day", "We email you your login. Your AI team will be ready."],
  ];
  const rows = steps.map(([h, p], i) => `
    <tr>
      <td valign="top" style="width:30px;padding:0 12px 16px 0"><div style="width:26px;height:26px;line-height:26px;border-radius:50%;background:${i === 0 ? "#2F6BFF" : "#E8E8ED"};color:${i === 0 ? "#FFFFFF" : "#6E6E73"};font-family:${F};font-size:13px;font-weight:700;text-align:center">${i + 1}</div></td>
      <td valign="top" style="padding:2px 0 16px;font-family:${F};text-align:left">
        <div style="font-size:15px;font-weight:600;color:#1D1D1F">${esc(h)}</div>
        <div style="font-size:14px;line-height:1.5;color:#6E6E73;margin-top:2px">${esc(p)}</div>
      </td>
    </tr>`).join("");
  const bodyHtml = `I'm Harper, one of the AI teammates at HarperLinks. Thanks for applying${biz ? " for " + esc(biz) : ""}. Your place in line is held.
    <div style="margin:20px auto 22px"><span style="display:inline-block;padding:8px 16px;border-radius:999px;background:#EEF3FF;color:#2F6BFF;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:17px;font-weight:700;letter-spacing:1px">${esc(clientNo)}</span>${pct ? `<span style="display:inline-block;margin-left:8px;padding:8px 14px;border-radius:999px;background:#E9F8EF;color:#1F8A55;font-family:${F};font-size:14px;font-weight:600">${pct}% off held for you</span>` : ""}</div>
    <div style="border-top:1px solid #EFEFF2;margin:0 0 18px"></div>
    <div style="font-family:${F};font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#A1A1A6;text-align:left;margin-bottom:14px">What happens now</div>
    <table role="presentation" cellspacing="0" cellpadding="0" width="100%">${rows}</table>
    <div style="font-size:13.5px;color:#86868B;margin-top:6px">Questions? Email us at <a href="mailto:harperlinksteam@gmail.com" style="color:#2F6BFF;text-decoration:none">harperlinksteam@gmail.com</a></div>`;
  const html = notify.wrapHtml({ title: `Hi ${esc(first)}, we got your application.`, bodyHtml, preheader: `You're ${clientNo} in line. Here's what happens now.` });
  const text = [
    `Hi ${first}, we got your application.`, "",
    `I'm Harper, one of the AI teammates at HarperLinks. Thanks for applying${biz ? " for " + biz : ""}. You're ${clientNo}${pct ? ", with " + pct + "% off held for you" : ""}.`, "",
    "What happens now:", ...steps.map(([h, p], i) => `${i + 1}. ${h}: ${p}`), "",
    "Questions? Email us at harperlinksteam@gmail.com", "", "Harper, HarperLinks · harperlinks.com",
  ].join("\n");
  return { subject: `We got your application, ${first} (${clientNo})`, text, html };
}

/* Signed up, never pressed Activate. Sent every 3 days, at most 3 times. */
function activateReminder({ name, nth, url }) {
  const first = String(name || "").trim().split(/\s+/)[0] || "there";
  const lines = nth > 1
    ? ["Your AI team is still waiting for you. It takes about two minutes to switch them on, and then they start posting, replying and booking for you."]
    : ["Your HarperLinks account is ready, but you haven't switched your AI team on yet. It takes about two minutes, and then they start posting, replying and booking for you."];
  const bodyHtml = esc(lines[0]) + `<div style="font-size:13.5px;color:#86868B;margin-top:18px">Need a hand? Reply to this email or write to <a href="mailto:harperlinksteam@gmail.com" style="color:#0071E3;text-decoration:none">harperlinksteam@gmail.com</a></div>`;
  const html = notify.wrapHtml({ title: `Hi ${esc(first)}, your AI team is ready.`, bodyHtml, buttonText: "Activate my account", buttonUrl: url, preheader: "Two minutes and your team gets to work." });
  const text = [`Hi ${first}, your AI team is ready.`, "", lines[0], "", "Activate: " + url, "", "Need a hand? harperlinksteam@gmail.com", "", "Harper, HarperLinks"].join("\n");
  return { subject: nth > 1 ? `${first}, your AI team is still waiting` : `${first}, switch your AI team on`, text, html };
}

module.exports = { acceptance, welcome, activateReminder };
