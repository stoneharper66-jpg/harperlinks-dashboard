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
  // The greyed-out examples on Settings → "What your AI knows about your
  // business". Every one of these used to be hardcoded plumber copy, so a
  // reiki practitioner filling in her card decks was shown a blocked drain
  // callout, a call-out fee and a lead plumber named Terry. That is the
  // exact mistake the words above exist to prevent, one page further in.
  examples: {
    description: "We're a family business in Perth. What we do, who we do it for, and what we're known for…",
    service: ["Your most-asked-about service", "$120"],
    hours: ["Mon–Fri", "9am – 5pm"],
    faq: ["Do you offer a free quote?", "Yes — the first chat is always free."],
    staff: ["Sam", "Owner"],
    locations: "Perth and the surrounding suburbs",
    voice: "friendly, straightforward, no jargon",
  },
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
    examples: {
      description: "We're a family plumbing business in South Perth. Blocked drains, hot water, emergencies…",
      service: ["Blocked drain callout", "$180"],
      hours: ["Mon–Fri", "7am – 5pm"],
      faq: ["Do you charge a call-out fee?", "Not for same-day bookings."],
      staff: ["Terry", "Lead plumber"],
      locations: "South Perth, Victoria Park, Como",
      voice: "friendly, Aussie, no jargon",
    },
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
    examples: {
      description: "We're a small studio in Fremantle. Treatments, memberships and the occasional workshop…",
      service: ["Cut and blow wave", "$85"],
      hours: ["Tue–Sat", "9am – 6pm"],
      faq: ["Do I need to book ahead?", "Walk-ins are welcome, but Saturdays fill up."],
      staff: ["Mia", "Senior stylist"],
      locations: "Fremantle, South Fremantle, White Gum Valley",
      voice: "warm, welcoming, never pushy",
    },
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
    examples: {
      description: "We're a corner cafe in Mount Lawley. All-day breakfast, local roasters, dog friendly…",
      service: ["Breakfast special", "$24"],
      hours: ["Mon–Sun", "6:30am – 2pm"],
      faq: ["Do you take bookings?", "For tables of six or more, yes."],
      staff: ["Jo", "Head chef"],
      locations: "Mount Lawley, Highgate, North Perth",
      voice: "relaxed, local, a bit cheeky",
    },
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
    examples: {
      description: "We're a small practice in West Perth. Tax, compliance and advice for owner-run businesses…",
      service: ["Individual tax return", "$220"],
      hours: ["Mon–Fri", "8:30am – 5pm"],
      faq: ["What do I need to bring?", "Last year's return and your income summaries."],
      staff: ["David", "Principal"],
      locations: "West Perth, Subiaco, Leederville",
      voice: "clear, professional, plain English",
    },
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
    examples: {
      description: "We're a boutique agency in Scarborough. Sales and property management along the coast…",
      service: ["Rental appraisal", "Free"],
      hours: ["Mon–Fri", "8:30am – 5:30pm"],
      faq: ["What's your management fee?", "8.8% including GST, with no hidden extras."],
      staff: ["Nicole", "Sales representative"],
      locations: "Scarborough, Trigg, Karrinyup",
      voice: "confident, local, straight-talking",
    },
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
    examples: {
      description: "We're a tutoring service in Joondalup. Maths and English, primary through to ATAR…",
      service: ["One-hour private lesson", "$75"],
      hours: ["Mon–Thu", "3:30pm – 8pm"],
      faq: ["Do you run group sessions?", "Yes — up to four students, $45 each."],
      staff: ["Priya", "Maths tutor"],
      locations: "Joondalup, Currambine, Edgewater",
      voice: "encouraging, patient, parent-friendly",
    },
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
    examples: { ...GENERIC.examples, ...(found.examples || {}) },
  };
}

/** For the picker: id, label and hint only. */
function list() {
  return NICHES.map((n) => ({ id: n.id, label: n.label, hint: n.hint || "" }));
}

module.exports = { niche, list, NICHES, GENERIC };
