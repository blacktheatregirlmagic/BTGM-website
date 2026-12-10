// BTGM Google Analytics (GA4), loaded in the <head> of every page.
// blacktheatregirlmagic.com uses G-YQ4EXM4GV2; juneteenthorlando.org uses its own property (JUNETEENTH_ID).
//
// What it sends: page views and the conversion events below. Nothing else, and never a name,
// email or other personal detail. Web addresses are trimmed before they go to Google, so private
// links (sign-in links, a company's private posting link) never reach Analytics. Only ad and
// campaign tags (gclid, gbraid, wbraid, utm_*) are kept, so Google Ads can credit its clicks.
//
// Conversion events, each sent only after the site confirms the save:
//   first_in_line_signup   Membership page "Be first in line" list (until Feb 1, 2027)
//   join_request           "Ask to join" on /members
//   opportunity_posted     Post an Opportunity form on /opportunities/post
//   future_members_signup  Future Members list on /future-members
//   donation_completed     reserved for the Donate page once Zeffy is live
//
// Not loaded on /members/confirm, /opportunities/posting or /members/share: their addresses carry
// sign-in keys, private posting links or what a member is sharing, so those pages send nothing.
//
// Runs only on the real site and on Netlify deploy previews (previews are marked as debug
// traffic so tests show in Analytics DebugView). Anywhere else, btgmTrack does nothing.
(function () {
  // Each domain reports to its own Analytics property, so BTGM numbers aren't mixed with
  // Juneteenth Orlando's. The Juneteenth pages on blacktheatregirlmagic.com count as BTGM.
  var BTGM_ID = 'G-YQ4EXM4GV2';
  var JUNETEENTH_ID = 'G-PENDING'; // juneteenthorlando.org; sends nothing until the real ID is set
  var h = location.hostname;
  var juneteenth = /(^|\.)juneteenthorlando\.org$/.test(h);
  var ID = juneteenth ? JUNETEENTH_ID : BTGM_ID;
  var live = /(^|\.)blacktheatregirlmagic\.com$/.test(h) || juneteenth;
  var preview = /--btgm-org\.netlify\.app$/.test(h);

  function noop(name, params, done) { if (typeof done === 'function') done(); }
  window.btgmTrack = noop;
  if ((!live && !preview) || ID.indexOf('PENDING') > -1) return;

  var KEEP = /^(gclid|gbraid|wbraid|utm_[a-z]+)$/;
  function clean(url) {
    try {
      var u = new URL(url, location.href), q = new URLSearchParams();
      u.searchParams.forEach(function (v, k) { if (KEEP.test(k)) q.append(k, v); });
      var s = q.toString();
      return u.origin + u.pathname + (s ? '?' + s : '');
    } catch (e) { return location.origin + location.pathname; }
  }

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  // 'set' trims the address on the conversion events below. Google's tag sends its own first page
  // view as soon as it loads, using the full address, whatever the code says; that is why the
  // three pages with private details in their address don't load this file at all.
  // No Google signals and no ad personalization: also turned off in the Analytics admin.
  var page = { page_location: clean(location.href), allow_google_signals: false, allow_ad_personalization_signals: false };
  if (document.referrer) page.page_referrer = clean(document.referrer);
  if (preview) page.debug_mode = true;
  gtag('set', page);
  gtag('config', ID, page);

  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
  document.head.appendChild(s);

  // btgmTrack('join_request') sends an event. Pass a function as the third argument to run it
  // once the event has gone out (or after one second at most), before leaving the page.
  window.btgmTrack = function (name, params, done) {
    var p = {}, k, called = false;
    for (k in params || {}) p[k] = params[k];
    if (preview) p.debug_mode = true;
    function finish() { if (!called) { called = true; if (typeof done === 'function') done(); } }
    if (typeof done === 'function') { p.event_callback = finish; p.event_timeout = 1000; setTimeout(finish, 1200); }
    try { gtag('event', name, p); } catch (e) { finish(); }
  };
})();
