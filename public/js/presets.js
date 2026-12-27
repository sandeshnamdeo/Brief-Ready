// public/js/presets.js — 3 curated judge demo presets + sample client follow-up reply
export const DEMO_PRESETS = [
  {
    id: 'conflict-website',
    badge: 'High Risk · Conflicts',
    badgeClass: 'danger',
    label: '1. Conflicting Website Brief',
    title: 'NovaCraft Studio Website Redesign',
    category: 'Website Development',
    message:
      'Hi! We need a super modern, clean 3-page website for NovaCraft Studio with a contact form and WhatsApp button. Please keep the design very simple and premium. Budget is around ₹25,000 and we need it ASAP. Also, before launch next Friday, make sure all 5 pages (Home, About, Services, Portfolio, Contact) are live and fully mobile responsive. Actually, if needed we can push launch to the end of next month and stretch the budget to ₹40,000, just let me know quickly!'
  },
  {
    id: 'vague-app',
    badge: 'Medium Risk · Vague',
    badgeClass: 'unclear',
    label: '2. Vague Mobile App Chat',
    title: 'FitTrack Student App MVP',
    category: 'Mobile Application',
    message:
      "Hey bro, I want to build an awesome fitness app like Cult.fit but simpler and faster for college students. Users should be able to log workouts and track streaks. Make the UI super sleek and intuitive. Let's launch soon so we can test it with friends. Tell me how much time it will take."
  },
  {
    id: 'clear-marketing',
    badge: 'Low Risk · Clear Spec',
    badgeClass: 'confirmed',
    label: '3. Clear Agency Brief',
    title: 'Q1 LinkedIn Lead-Gen Campaign',
    category: 'Digital Marketing',
    message:
      'We are hiring your agency for a 6-week LinkedIn lead-generation campaign for CloudLedger (B2B accounting SaaS) targeting CFOs in India. Deliverables: 12 carousel posts, 4 sponsored ad creatives, and weekly KPI reports every Monday. Fixed budget: ₹60,000 including ad spend. Start date: January 12, 2027; end date: February 23, 2027. Content approval and brand assets will be provided by Priya Mehta (Marketing Head) by January 8, 2027. Success metric: 40 qualified demo signups.'
  }
];

export const SAMPLE_CLIENT_REPLY =
  'Thanks for the clear questions! Here are the final decisions: 1) Let us go with all 5 pages (Home, About, Services, Portfolio, Contact). 2) Final confirmed deadline is January 25, 2027. 3) Confirmed budget is ₹38,000. 4) Brand logo, copy, and project photos will be shared by Rohan Verma by January 4, 2027. 5) For design style, follow Linear.app minimal dark-accent layout. Oh, and one small extra thing—can you also add a Razorpay payment gateway and a full client login dashboard so customers can track invoices?';