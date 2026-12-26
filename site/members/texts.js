// Texts (Twilio), added Dec 15, 2026.
// 1. Profile tab, "Texts" card: add a mobile number (we text a code to check it), tick consent,
//    choose which texts. A checked number also lets her sign in with a texted code.
// 2. Team tab, "Text members" (superadmins only): one event text to every member who turned event texts on.
// Both stay hidden until the server says texts are switched on.
(function () {
  'use strict';
  function ui() { return window.BTGMCommunity && window.BTGMCommunity.ui; }
  function $(id) { return document.getElementById(id); }

  // ---- 1. her settings ---------------------------------------------------------------------
  function settings(box) {
    var u = ui(); if (!u || !box) return;
    var el = u.el, btn = u.btn, api = u.api, say = u.say;
    box.dataset.built = '1';
    api('/api/member/phone').then(function (r) {
      if (!r.ok || !r.data.verifyOn) { box.hidden = true; return; }
      box.hidden = false; draw(r.data);
    });
    function draw(d) {
      box.replaceChildren();
      var msg = el('p', 'cm-msg'); msg.hidden = true;
      box.append(el('h2', 'mb-h2', 'Texts'));
      if (!d.verified) {
        box.append(el('p', 'cm-note', 'Add your mobile number to sign in with a texted code' + (d.textsOn ? ' and get texts about new paid postings, Big Auditions and reminders' : '') + '. Your number stays private. It never shows on your profile.'));
        var f = el('label', 'cm-field'); f.append(el('span', '', 'Mobile number (US)'));
        var ph = el('input'); ph.type = 'tel'; ph.autocomplete = 'tel-national'; ph.setAttribute('inputmode', 'tel'); ph.placeholder = '407 555 0123'; f.append(ph);
        var c = el('label', 'cm-row'); c.style.cssText = 'flex-wrap:nowrap;align-items:flex-start';
        var ci = el('input'); ci.type = 'checkbox'; ci.style.cssText = 'accent-color:#ECBF31;width:22px;height:22px;flex:none;margin-top:2px';
        c.append(ci, el('span', 'cm-note', d.consentText));
        var send = btn('cm-btn', 'Text me a code', function () {
          send.disabled = true;
          api('/api/member/phone', { phone: ph.value, consent: ci.checked }).then(function (r) {
            send.disabled = false;
            if (!r.ok) { say(msg, r.data.error || 'That didn’t go through.', false); return; }
            draw(r.data);
          });
        });
        box.append(f, c, send);
        if (d.waitingFor) {
          var cf = el('label', 'cm-field'); cf.append(el('span', '', 'Code we texted to ' + d.waitingFor));
          var code = el('input'); code.setAttribute('inputmode', 'numeric'); code.autocomplete = 'one-time-code'; code.maxLength = 10; cf.append(code);
          var ok = btn('cm-btn', 'Check the code', function () {
            ok.disabled = true;
            api('/api/member/phone', { code: code.value }).then(function (r) {
              ok.disabled = false;
              if (!r.ok) { say(msg, r.data.error || 'That code didn’t match.', false); return; }
              draw(r.data); say(box.querySelector('.cm-msg'), 'Your number is saved.', true);
            });
          });
          box.append(cf, ok);
        }
        box.append(msg); return;
      }
      box.append(el('p', 'cm-note', 'Your number: ' + d.phone + '. You can sign in with a texted code instead of an email link.'));
      var P = d.prefs;
      if (d.textsOn) {
        var on = el('label', 'cm-row'); on.style.cssText = 'justify-content:space-between;flex-wrap:nowrap;gap:12px';
        var oi = el('input'); oi.type = 'checkbox'; oi.checked = P.on; oi.style.cssText = 'accent-color:#ECBF31;width:22px;height:22px;flex:none';
        on.append(el('span', '', 'Text me from BTGM'), oi); box.append(on);
        var again = null, agreeRow = null;
        if (P.optedOutAt) box.append(el('p', 'cm-note', 'You replied STOP, so texts are off. To turn them back on, tick the box below and text START to the BTGM number.'));
        if (!P.consentAt || P.optedOutAt || !P.postingsAgreed) {
          again = el('input'); again.type = 'checkbox'; again.style.cssText = 'accent-color:#ECBF31;width:22px;height:22px;flex:none;margin-top:2px';
          var al = agreeRow = el('label', 'cm-row'); al.style.cssText = 'flex-wrap:nowrap;align-items:flex-start'; al.append(again, el('span', 'cm-note', d.consentText)); box.append(al);
        }
        // Agreed before postings were part of the wording: the box shows once she switches postings on
        var oldWording = !!P.consentAt && !P.optedOutAt && !P.postingsAgreed;
        var kinds = [['postings', 'New paid postings and Big Auditions', 'When a paid posting that fits your alert choices or a Big Audition goes on the board. At most 2 a day.'], ['rsvp', 'RSVP reminders', 'The day before an audition or event you said you’re going to.'], ['deadline', 'Deadline reminders', 'The day before a posting you tapped Interested on closes.'], ['event', 'BTGM event news', 'From the BTGM team, at most 2 a day.']];
        var picks = {};
        kinds.forEach(function (k) {
          var l = el('label', 'cm-row'); l.style.cssText = 'justify-content:space-between;flex-wrap:nowrap;gap:12px';
          var t = el('span', '', k[1]); t.append(el('br')); t.append(el('span', 'cm-note', k[2]));
          var i = el('input'); i.type = 'checkbox'; i.checked = P[k[0]]; i.style.cssText = 'accent-color:#ECBF31;width:22px;height:22px;flex:none';
          picks[k[0]] = i; l.append(t, i); box.append(l);
        });
        if (oldWording) {
          agreeRow.hidden = true;
          picks.postings.closest('label').after(agreeRow);
          picks.postings.addEventListener('change', function () { agreeRow.hidden = !picks.postings.checked; });
        }
        box.append(el('p', 'cm-note', 'Texts follow your quiet hours and pause, and you’ll never get more than 3 in a day. Reply STOP to any text to stop them.'));
        var save = btn('cm-btn', 'Save text settings', function () {
          var body = { prefs: { on: oi.checked, postings: picks.postings.checked, rsvp: picks.rsvp.checked, deadline: picks.deadline.checked, event: picks.event.checked } };
          if (again) body.consent = again.checked && !agreeRow.hidden;
          save.disabled = true;
          api('/api/member/phone', body).then(function (r) {
            save.disabled = false;
            if (!r.ok) { say(msg, r.data.error || 'That didn’t save.', false); return; }
            draw(r.data); say(box.querySelector('.cm-msg'), 'Saved.', true);
          });
        });
        box.append(save);
      } else {
        box.append(el('p', 'cm-note', 'Texts about postings, Big Auditions and events are coming soon. We’ll let you know when you can turn them on.'));
      }
      box.append(btn('cm-link', 'Remove my number', function () {
        if (!window.confirm('Remove your number? You’ll stop getting texts and sign in by email only.')) return;
        api('/api/member/phone', { remove: true }).then(function (r) { if (r.ok) draw(r.data); else say(msg, r.data.error || 'That didn’t go through.', false); });
      }), msg);
    }
  }

  // ---- 2. team: text members ---------------------------------------------------------------
  function team() {
    var sec = $('txt'); var u = ui(); if (!sec || !u) return;
    var el = u.el, btn = u.btn, api = u.api, say = u.say;
    api('/api/team/texts').then(function (r) {
      if (!r.ok || !r.data.textsOn) { sec.hidden = true; return; }
      sec.hidden = false; draw(r.data);
    });
    function draw(d) {
      var box = $('txt-body'); box.replaceChildren();
      var msg = el('p', 'cm-msg'); msg.hidden = true;
      box.append(el('p', 'ob-note', d.reach + (d.reach === 1 ? ' member has' : ' members have') + ' BTGM event texts turned on.'));
      if (d.canSend) {
        var f = el('label', 'cm-field'); f.append(el('span', '', 'Your text'));
        var t = el('textarea'); t.maxLength = d.maxLength; t.rows = 3; t.placeholder = 'Short and clear: what, when, where, and a link if there is one.';
        var n = el('span', 'cm-note', '0 of ' + d.maxLength);
        t.addEventListener('input', function () { n.textContent = t.value.length + ' of ' + d.maxLength; });
        f.append(t, n);
        box.append(f, el('p', 'cm-note', 'It goes out as "BTGM: your text Reply STOP to stop." Members in quiet hours get it when they end. The team can send 2 a day.'));
        var send = btn('cm-btn', 'Text ' + d.reach + (d.reach === 1 ? ' member' : ' members'), function () {
          if (!t.value.trim()) { say(msg, 'Write the text first.', false); return; }
          if (!window.confirm('Send this text to ' + d.reach + (d.reach === 1 ? ' member' : ' members') + '? It can’t be taken back.\n\n' + t.value.trim())) return;
          send.disabled = true;
          api('/api/team/texts', { body: t.value, reach: d.reach }).then(function (r) {
            send.disabled = false;
            if (!r.ok) { say(msg, r.data.error || 'That didn’t go through.', false); if (r.data.reach != null) { d.reach = r.data.reach; draw(d); } return; }
            say(msg, 'Sent to ' + r.data.sent + '. ' + (r.data.waiting ? r.data.waiting + ' more go out when their quiet hours end.' : ''), true);
            api('/api/team/texts').then(function (x) { if (x.ok) { var keep = msg.textContent; draw(x.data); say($('txt-body').querySelector('.cm-msg'), keep, true); } });
          });
        });
        send.disabled = !d.reach;
        box.append(send);
      } else {
        box.append(el('p', 'cm-note', 'Only superadmins can text members.'));
      }
      box.append(msg);
      if (d.recent.length) {
        box.append(el('h3', 'mb-h2', 'Recent texts'));
        var ul = el('ul', 'mb-list');
        d.recent.forEach(function (b) {
          var li = el('li', 'mb-row'); li.style.cssText = 'flex-direction:column;align-items:flex-start;gap:4px';
          li.append(el('span', '', b.body));
          li.append(el('span', 'ob-note', new Date(b.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + (b.by ? ' by ' + b.by : '') + ' · ' + b.sent + ' sent' + (b.waiting ? ', ' + b.waiting + ' waiting' : '') + (b.failed ? ', ' + b.failed + ' not sent' : '')));
          ul.append(li);
        });
        box.append(ul);
      }
    }
  }

  window.BTGMTexts = { settings: settings, team: team };
  // community.js may have drawn the Texts card before this script loaded
  var pending = $('cm-texts'); if (pending && !pending.dataset.built) settings(pending);
})();
