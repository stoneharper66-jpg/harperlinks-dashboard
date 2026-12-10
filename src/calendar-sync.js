/* Bookings ↔ the customer's own Google Calendar.

   Two jobs, both only when this account has connected its calendar:
     1. Before a booking is made or moved, anything busy in Google at that
        time counts as a clash — so Harper can't book over the dentist.
     2. After a booking is saved, it's written into Google, and kept in step
        when it's moved, edited or cancelled.

   Neither job is allowed to stop the business taking a booking. If Google is
   down or the connection has been revoked, the booking still happens here,
   and the activity feed says the calendar step didn't. */

const gcal = require("./gcal");
const store = require("./store");

const DEFAULT_MINUTES = 60;

function connected() {
  return gcal.isConfigured() && !!gcal.getToken();
}

function endOf(appt) {
  return new Date(new Date(appt.startsAt).getTime() + (appt.durationMinutes || DEFAULT_MINUTES) * 60e3);
}

function eventFor(appt) {
  return {
    title: `${appt.service} — ${appt.customer_name}`,
    description: [appt.phone ? `Phone: ${appt.phone}` : "", "Booked through HarperLinks."].filter(Boolean).join("\n"),
    startTime: appt.startsAt,
    endTime: endOf(appt),
  };
}

/* Is anything busy in Google between start and start+minutes? Returns
   { start } of the first busy block, or null. The booking's own event is
   ignored, so moving a booking by ten minutes doesn't clash with itself.
   Titles are deliberately not returned: Harper may be talking to a member
   of the public, and the owner's calendar is private. */
async function clash(startISO, minutes, ownEventId) {
  if (!connected()) return null;
  try {
    const token = await gcal.accessToken();
    const start = new Date(startISO);
    const end = new Date(start.getTime() + (minutes || DEFAULT_MINUTES) * 60e3);
    const events = await gcal.listEvents("primary", {
      startTime: start, endTime: end, accessToken: token, maxResults: 20,
    });
    const hit = events.find((e) => e.busy && e.id !== ownEventId);
    return hit ? { start: hit.start } : null;
  } catch (e) {
    store.logActivityThrottled("calendar", `Couldn't check Google Calendar for clashes — ${e.message}`);
    return null;
  }
}

// Save the Google event id against the booking, on a fresh read — the
// Google call is a wait, and the list may have changed during it.
function remember(apptId, eventId) {
  const appts = store.getCol("appointments");
  const a = appts.find((x) => x.id === apptId);
  if (!a) return;
  if (eventId) a.gcalEventId = eventId; else delete a.gcalEventId;
  store.saveCol("appointments", appts);
}

function failed(appt, what, e) {
  const verb = { add: "add {n} to", update: "update {n} in", remove: "remove {n} from" }[what];
  const n = `${appt.customer_name}'s booking`;
  store.logActivity("calendar", `Couldn't ${verb.replace("{n}", n)} Google Calendar — ${e.message}`, appt.id);
}

// A new booking → a new Google event. Returns true if it landed.
async function push(appt) {
  if (!connected() || appt.status === "cancelled") return false;
  try {
    const token = await gcal.accessToken();
    const ev = await gcal.createEvent("primary", Object.assign(eventFor(appt), { accessToken: token }));
    remember(appt.id, ev.id);
    return true;
  } catch (e) {
    failed(appt, "add", e);
    return false;
  }
}

// An edited booking → the same change in Google.
async function update(appt) {
  if (!connected()) return false;
  if (!appt.gcalEventId) return push(appt);
  try {
    const token = await gcal.accessToken();
    if (appt.status === "cancelled") {
      await gcal.deleteEvent("primary", appt.gcalEventId, { accessToken: token });
      remember(appt.id, null);
    } else {
      await gcal.updateEvent("primary", appt.gcalEventId, Object.assign(eventFor(appt), { accessToken: token }));
    }
    return true;
  } catch (e) {
    failed(appt, appt.status === "cancelled" ? "remove" : "update", e);
    return false;
  }
}

module.exports = { connected, clash, push, update };
