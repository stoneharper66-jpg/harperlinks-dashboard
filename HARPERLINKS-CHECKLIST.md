# HarperLinks catch-up checklist

Things still to do or decide. Tick them off as they're done.

## Website orders
- [ ] Record real screen recordings for the add-on demos (online booking, shop, copywriting, Google setup, Google Business Profile, logo, blog, gallery, reviews wall, domain). Coded animations stand in for now (`public/site-demos.js`).
- [ ] Check the add-on prices. Base is A$99 (your call). Add-ons A$9–A$49 were set by Claude to match (`src/site-offer.js`).
- [ ] Make sure the live Stripe webhook sends `checkout.session.completed`, so paid website orders show as paid.

## Accounts and setup
- [ ] GoHighLevel: turn on `socialplanner/statistics.readonly` and `socialplanner/post.readonly` on the Private Integration key, so live social numbers stop showing dashes.
- [ ] Railway: move to the Hobby plan (needed for new-style videos on live), then cancel Netlify.
- [ ] Twilio: sign up so Harper can answer phone calls.
- [ ] Favicons are still the old ones.
- [ ] Makeover feature: send the reference screenshots.
- [ ] Delete the old failed live draft.
