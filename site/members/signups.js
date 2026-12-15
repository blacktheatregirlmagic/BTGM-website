// Volunteer sign-ups and vendor interest in the member app, added Dec 15, 2026.
// 1. Profile tab, "Volunteer with BTGM": shows what she signed up for and opens /volunteer (same form as the website,
//    filled in with her account).
// 2. Team tab, "Volunteers and vendors" (superadmins only): the sign-up lists, status and a team note per person,
//    copy emails, and "mark as emailed" for vendors once the application email has gone out.
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function api(path, body) {
    var o = body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    return fetch(path, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); })
      .catch(function () { return { ok: false, status: 0, data: { error: 'You seem to be offline. Please try again.' } }; });
  }
  function say(node, text, good) { node.textContent = text; node.style.color = good ? '#5DBB6B' : '#F0544F'; node.hidden = !text; }
  var day = function (t) { return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };

  // ---- 1. her own card ---------------------------------------------------------------------
  function member() {
    var box = $('vol-card'); if (!box) return;
    api('/api/volunteer').then(function (r) {
      if (!r.ok || !r.data.open) return;
      var m = r.data.mine; box.hidden = false;
      var body = $('vol-card-body'); body.replaceChildren();
      if (!m) {
        body.append(el('p', 'ob-note', 'Help at the free Juneteenth Lunch and Learn on June 19, 2027, or lend a hand year-round as BTGM turns ten.'));
      } else {
        var bits = [];
        if (m.eventRoles.length || m.eventShifts.length) bits.push('June 19: ' + m.eventRoles.concat(m.eventShifts).join(', '));
        if (m.yearRound.length) bits.push('Year-round: ' + m.yearRound.join(', '));
        if (m.otherHelp) bits.push('Other: ' + m.otherHelp);
        body.append(el('p', 'ob-note', 'You signed up on ' + day(m.updatedAt) + '. Someone from the team will reach out by email before anything is scheduled.'));
        var ul = el('ul', 'mb-list'); bits.forEach(function (b) { ul.append(el('li', 'mb-row', b)); }); body.append(ul);
      }
      var a = el('a', 'ob-btn', m ? 'Change my answers' : 'Sign up to volunteer'); a.href = '/volunteer'; body.append(a);
    });
  }

  // ---- 2. team lists -----------------------------------------------------------------------
  var S = { tab: 'volunteers', filter: 'all', d: null };
  var LABEL = { new: 'New', contacted: 'Contacted', confirmed: 'Confirmed', not_now: 'Not now', answered: 'Answered', applied: 'Applied', not_a_fit: 'Not a fit' };
  function team() {
    var sec = $('sgn'); if (!sec) return;
    api('/api/team/signups').then(function (r) {
      if (!r.ok) { sec.hidden = true; return; }
      sec.hidden = false; S.d = r.data; draw();
    });
  }
  function draw() {
    var box = $('sgn-body'), d = S.d; box.replaceChildren();
    if (!d.open) { box.append(el('p', 'ob-note', 'The sign-up lists switch on once supabase/volunteers.sql has been run in Supabase.')); return; }
    var v = d.volunteers, w = d.vendors;
    var stats = el('div', 'mb-stats');
    [[v.length, 'volunteers'], [v.filter(function (x) { return x.eventRoles.length || x.eventShifts.length; }).length, 'for June 19', true],
     [w.filter(function (x) { return x.notify && !x.emailedAt; }).length, 'vendors waiting for the application'], [w.filter(function (x) { return x.question && x.status === 'new'; }).length, 'vendor questions to answer']]
      .forEach(function (s) { var t = el('div', 'mb-stat' + (s[2] ? ' hi' : '')); t.append(el('b', '', String(s[0])), el('span', '', s[1])); stats.append(t); });
    box.append(stats);

    var tabs = el('div', 'ob-filters'); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'List');
    [['volunteers', 'Volunteers'], ['vendors', 'Vendors']].forEach(function (t) {
      var b = btn('', t[1], function () { S.tab = t[0]; S.filter = 'all'; draw(); }); b.setAttribute('aria-pressed', String(S.tab === t[0])); tabs.append(b);
    });
    box.append(tabs);
    var filters = el('div', 'ob-filters'); filters.setAttribute('role', 'group'); filters.setAttribute('aria-label', 'Show');
    var opts = S.tab === 'volunteers'
      ? [['all', 'All'], ['june', 'June 19'], ['year', 'Year-round'], ['new', 'New']]
      : [['all', 'All'], ['waiting', 'Waiting for the application'], ['questions', 'Questions'], ['new', 'New']];
    opts.forEach(function (o) { var b = btn('', o[1], function () { S.filter = o[0]; draw(); }); b.setAttribute('aria-pressed', String(S.filter === o[0])); filters.append(b); });
    box.append(filters);

    var rows = (S.tab === 'volunteers' ? v : w).filter(function (x) {
      if (S.filter === 'all') return true;
      if (S.filter === 'new') return x.status === 'new';
      if (S.filter === 'june') return x.eventRoles.length || x.eventShifts.length;
      if (S.filter === 'year') return x.yearRound.length || x.otherHelp;
      if (S.filter === 'waiting') return x.notify && !x.emailedAt;
      if (S.filter === 'questions') return !!x.question;
      return true;
    });
    var msg = el('p', 'ob-msg'); msg.hidden = true;
    var actions = el('div', 'mb-actions'); actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px';
    var copyBox = el('textarea', 'mb-copy'); copyBox.readOnly = true; copyBox.hidden = true; copyBox.setAttribute('aria-label', 'Emails');
    actions.append(btn('mb-ghost', 'Copy these emails', function () {
      copyBox.value = rows.map(function (x) { return x.email; }).join(', '); copyBox.hidden = false; copyBox.select();
      try { navigator.clipboard.writeText(copyBox.value).then(function () { say(msg, 'Copied ' + rows.length + ' emails. Paste them in Bcc.', true); }); } catch (e) {}
    }));
    if (S.tab === 'vendors' && S.filter === 'waiting' && rows.length) {
      actions.append(btn('mb-ghost', 'Mark these ' + rows.length + ' as emailed', function () {
        if (!window.confirm('Mark ' + rows.length + ' vendors as sent the application? Do this after the email has gone out.')) return;
        api('/api/team/signups', { kind: 'vendor', emailed: rows.map(function (x) { return x.id; }) }).then(function (r) {
          if (!r.ok) { say(msg, r.data.error || 'That didn’t save.', false); return; }
          team();
        });
      }));
    }
    box.append(el('p', 'ob-note', rows.length + (rows.length === 1 ? ' person' : ' people') + ' in this list, newest first.'), actions, copyBox, msg);
    var ul = el('ul', 'mb-list');
    rows.forEach(function (x) { ul.append(S.tab === 'volunteers' ? volRow(x) : venRow(x)); });
    box.append(ul);
  }
  function line(li, label, text) { if (!text) return; var p = el('span', ''); p.append(el('b', '', label + ': '), document.createTextNode(text)); li.append(p); }
  function editors(li, kind, x) {
    var row = el('div', ''); row.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding-top:6px';
    var sel = el('select', 'mb-copy'); sel.style.cssText = 'min-height:44px;width:auto;margin:0';
    S.d.statuses[kind].forEach(function (s) { var o = el('option', '', LABEL[s] || s); o.value = s; o.selected = x.status === s; sel.append(o); });
    sel.setAttribute('aria-label', 'Status for ' + x.name);
    var note = el('input', 'mb-copy'); note.type = 'text'; note.value = x.note; note.placeholder = 'Team note'; note.maxLength = 1000;
    note.style.cssText = 'min-height:44px;flex:1 1 220px;margin:0'; note.setAttribute('aria-label', 'Team note for ' + x.name);
    var m = el('span', 'ob-note'); m.hidden = true;
    var save = btn('mb-ghost', 'Save', function () {
      save.disabled = true;
      api('/api/team/signups', { kind: kind, id: x.id, status: sel.value, note: note.value }).then(function (r) {
        save.disabled = false;
        if (!r.ok) { say(m, r.data.error || 'That didn’t save.', false); return; }
        x.status = r.data.row.status; x.note = r.data.row.note; say(m, 'Saved.', true);
      });
    });
    row.append(sel, note, save, m); li.append(row);
  }
  function volRow(x) {
    var li = el('li', 'mb-row');
    var top = el('span', ''); top.append(el('b', '', x.name), document.createTextNode(' · ' + (LABEL[x.status] || x.status) + ' · ' + (x.isMember ? 'member, ' : '') + 'signed up ' + day(x.updatedAt)));
    li.append(top);
    line(li, 'Contact', x.email + (x.phone ? ' · ' + x.phone : '') + (x.texts ? ' · OK to text about shifts' : ''));
    line(li, 'June 19 roles', x.eventRoles.join(', '));
    line(li, 'June 19 shifts', x.eventShifts.join(', '));
    line(li, 'Year-round', x.yearRound.join(', '));
    line(li, 'Something else', x.otherHelp);
    line(li, 'Where', x.region);
    line(li, 'Free', x.availability);
    line(li, 'Experience', x.experience);
    line(li, 'Access needs', x.accommodations);
    if (x.eventRoles.length || x.eventShifts.length) li.append(el('span', 'ob-note', x.inNotion ? 'Also on the June 19 roster in Notion.' : 'Not copied to the Notion roster (check that Notion is connected).'));
    editors(li, 'volunteer', x);
    return li;
  }
  function venRow(x) {
    var li = el('li', 'mb-row');
    var top = el('span', ''); top.append(el('b', '', x.business), document.createTextNode(' · ' + x.name + ' · ' + (LABEL[x.status] || x.status) + ' · ' + day(x.updatedAt)));
    li.append(top);
    line(li, 'Contact', x.email + (x.phone ? ' · ' + x.phone : ''));
    line(li, 'Section', x.section);
    line(li, 'Sells', x.category);
    line(li, 'Link', x.link);
    line(li, 'Question', x.question);
    li.append(el('span', 'ob-note', x.notify ? (x.emailedAt ? 'Sent the application on ' + day(x.emailedAt) + '.' : 'Wants the application when it opens.') : 'Didn’t ask for the application email.'));
    editors(li, 'vendor', x);
    return li;
  }

  window.BTGMSignups = { member: member, team: team };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', member); else member();
})();
