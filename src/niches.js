// What this business calls things.
//
// A plumber doesn't have "leads in a pipeline", he has jobs he's quoted. A
// salon doesn't have "appointments with contacts", it has bookings with
// clients. Showing every trade the same CRM vocabulary is the fastest way to
// look like software built by someone who has never run their business.
//
// Only the WORDS change. Lead statuses keep their stored ids ("new",
// "qualified", "won"), so switching a business type re-labels the board and
// never rewrites a single record — and switching back is free.
//
// Adding a trade is this file and nothing else.

const GENERIC = {
  id: "generic",
  label: "General business",
  words: {
    customers: "Customers",     // sidebar + page title for the lead board
    customer: "customer",
    lead: "enquiry",
    leads: "Enquiries",
    appointments: "Appointments",
    appointment: "appointment",
    newLead: "New enquiry",
  },
  // keyed by the stored status id — never by position
  stages: {
    new: "New", contacted: "Contacted", qualified: "Qualified",
    proposal: "Proposal", negotiation: "Negotiation", won: "Won", lost: "Lost",
  },
  suggestions: [
    "Learn my business from my website",
    "Write me 5 posts for next week",
    "Who hasn't heard back from us?",
  ],
};

// Each trade overrides only what it actually says differently.
const NICHES = [
  GENERIC,
  {
    id: "trades",
    label: "Trades & home services",
    hint: "Plumber, electrician, builder, landscaper",
    words: {
      customers: "Jobs", customer: "customer", lead: "job", leads: "Jobs",
      appointments: "Schedule", appointment: "visit", newLead: "New job",
    },
    stages: {
      new: "Enquiry", contacted: "Contacted", qualified: "Site visit",
      proposal: "Quoted", negotiation: "Negotiating", won: "Booked in", lost: "Lost",
    },
    suggestions: [
      "Post a before-and-after from last week's job",
      "Chase every quote I haven't heard back on",
      "Write a post about why gutters matter before winter",
    ],
  },
  {
    id: "beauty",
    label: "Beauty & wellness",
    hint: "Salon, barber, gym, physio, clinic",
    words: {
      customers: "Clients", customer: "client", lead: "enquiry", leads: "Enquiries",
      appointments: "Bookings", appointment: "booking", newLead: "New client",
    },
    stages: {
      new: "Enquiry", contacted: "Replied", qualified: "Consultation",
      proposal: "Quoted", negotiation: "Deciding", won: "Booked", lost: "Didn't book",
    },
    suggestions: [
      "Fill next week's quiet slots",
      "Message clients who haven't been in for 8 weeks",
      "Write a post about our most-booked treatment",
    ],
  },
  {
    id: "hospitality",
    label: "Hospitality & retail",
    hint: "Cafe, restaurant, shop, florist",
    words: {
      customers: "Customers", customer: "customer", lead: "enquiry", leads: "Enquiries",
      appointments: "Bookings", appointment: "booking", newLead: "New enquiry",
    },
    stages: {
      new: "Enquiry", contacted: "Replied", qualified: "Interested",
      proposal: "Quoted", negotiation: "Deciding", won: "Confirmed", lost: "Lost",
    },
    suggestions: [
      "Post this week's specials",
      "Write a post for the weekend rush",
      "Who enquired about functions and never heard back?",
    ],
  },
  {
    id: "professional",
    label: "Professional services",
    hint: "Agent, accountant, lawyer, consultant",
    words: {
      customers: "Clients", customer: "client", lead: "enquiry", leads: "Enquiries",
      appointments: "Meetings", appointment: "meeting", newLead: "New enquiry",
    },
    stages: {
      new: "Enquiry", contacted: "Contacted", qualified: "Qualified",
      proposal: "Proposal sent", negotiation: "Negotiating", won: "Signed", lost: "Lost",
    },
    suggestions: [
      "Follow up every proposal still sitting unanswered",
      "Write a post explaining what we actually do",
      "Draft this month's client update",
    ],
  },
  {
    id: "property",
    label: "Property & real estate",
    hint: "Agency, property manager, developer",
    words: {
      customers: "Buyers & sellers", customer: "client", lead: "enquiry", leads: "Enquiries",
      appointments: "Inspections", appointment: "inspection", newLead: "New enquiry",
    },
    stages: {
      new: "Enquiry", contacted: "Contacted", qualified: "Inspected",
      proposal: "Offer made", negotiation: "Negotiating", won: "Under contract", lost: "Lost",
    },
    suggestions: [
      "Write the listing copy for my newest property",
      "Remind everyone about Saturday's open home",
      "Who came through an inspection and never followed up?",
    ],
  },
  {
    id: "education",
    label: "Education & coaching",
    hint: "Tutor, driving school, course, coach",
    words: {
      customers: "Students", customer: "student", lead: "enquiry", leads: "Enquiries",
      appointments: "Lessons", appointment: "lesson", newLead: "New student",
    },
    stages: {
      new: "Enquiry", contacted: "Contacted", qualified: "Trial booked",
      proposal: "Quoted", negotiation: "Deciding", won: "Enrolled", lost: "Didn't enrol",
    },
    suggestions: [
      "Post a student result from this term",
      "Message everyone who asked about prices and never booked",
      "Write next term's enrolment post",
    ],
  },
];

const BY_ID = Object.fromEntries(NICHES.map((n) => [n.id, n]));

/** A complete set of words — the trade's own, with the generic ones behind. */
function niche(id) {
  const found = BY_ID[id] || GENERIC;
  return {
    id: found.id,
    label: found.label,
    hint: found.hint || "",
    words: { ...GENERIC.words, ...(found.words || {}) },
    stages: { ...GENERIC.stages, ...(found.stages || {}) },
    suggestions: found.suggestions || GENERIC.suggestions,
  };
}

/** For the picker: id, label and hint only. */
function list() {
  return NICHES.map((n) => ({ id: n.id, label: n.label, hint: n.hint || "" }));
}

module.exports = { niche, list, NICHES, GENERIC };
