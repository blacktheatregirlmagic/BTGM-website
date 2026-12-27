// BTGM team only: the member list, each member's profile and history, and remove and restore.
// The list has its own page, /members/list (site/members/list.html): it opens on active members, and each
// name links to her profile and history at /members/list?m=<id>. In the member space (home.html) the same
// profile and history open in a sheet from the Team tab (member activity, reports).
// The server checks the team on every call (/api/team/members); members never get this list.
(function () {
  'use strict';
  var ui = function () { return window.BTGMCommunity && window.BTGMCommunity.ui; };
  var S = { items: [], canRemove: false, status: 'approved', q: '' };
  var PAGE = '/members/list';
  var onPage = function () { return !!document.getElementById('tm-page'); };
  var FILTERS = [['approved', 'Active'], ['waiting', 'Waiting'], ['pending', 'Asked to join'], ['removed', 'Removed'], ['declined', 'Declined'], ['all', 'Everyone']];
  function $(id) { return document.getElementById(id); }
  function day(t) { return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  function when(t) { return new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }

  function draw() {
    var u = ui(), list = $('tm-list'); if (!u || !list) return;
    var q = S.q.trim().toLowerCase();
    var rows = S.items.filter(function (m) {
      if (S.status !== 'all' && m.status !== S.status) return false;
      return !q || [m.name, m.email, m.region, m.label, m.role, m.invitedBy].join(' ').toLowerCase().indexOf(q) > -1;
    });
    list.replaceChildren();
    $('tm-count').textContent = rows.length + (rows.length === 1 ? ' person' : ' people') + (q ? ' match' : '') + '.';
    rows.slice(0, 300).forEach(function (m) {
      var li = u.el('li', 'mb-row tm-row');
      var b = u.el('a', 'tm-open'); b.href = PAGE + '?m=' + encodeURIComponent(m.id);
      b.setAttribute('aria-label', 'Open ' + (m.name || m.email) + '’s profile and history');
      var av = u.el('span', 'cm-av sm');
      if (m.photo) { var i = u.el('img'); i.src = m.photo; i.alt = ''; av.append(i); } else av.textContent = u.initials(m.name || m.email);
      var t = u.el('span', 'tm-txt');
      t.append(u.el('b', '', m.name || m.email));
      t.append(u.el('span', '', [m.email, S.status === 'all' || m.status !== 'approved' ? (m.status === 'approved' ? 'Active' : m.statusLabel) : '', (m.role || m.label) + (m.invitedBy ? ' by ' + m.invitedBy : ''), m.region, m.paused ? 'Posting paused' : ''].filter(Boolean).join(' · ')));
      t.append(u.el('span', 'ob-note', 'Added ' + day(m.added) + (m.lastSeen ? ' · last visit ' + day(m.lastSeen) : ' · never signed in')));
      b.append(av, t); li.append(b); list.append(li);
    });
    if (rows.length > 300) list.append(u.el('li', 'ob-note', 'Showing the first 300. Search to narrow it down.'));
  }

  function igLine(ig) {
    var n = $('tm-ig'); if (!n) return;
    if (!ig || !ig.on) { n.textContent = 'Instagram to the Feed: off. It starts once BTGM’s Instagram is connected to Meta.'; return; }
    if (ig.error) { n.textContent = 'Instagram to the Feed is NOT working: ' + ig.error.text + ' (since ' + when(ig.error.at) + ').'; n.style.color = '#F0544F'; return; }
    n.style.color = '';
    n.textContent = ig.lastOk ? 'Instagram to the Feed: on. Last check worked ' + when(ig.lastOk) + '. ' + ig.posted + (ig.posted === 1 ? ' post' : ' posts') + ' brought in since ' + day(ig.started) + '.'
      : 'Instagram to the Feed: on, waiting for its first check.';
    if (ig.collabError) n.textContent += ' Artists’ collab posts are NOT coming in: ' + ig.collabError;
  }

  function load() {
    var u = ui(); if (!u || !onPage()) return;
    u.api('/api/team/members').then(function (r) {
      if (r.status === 401) { location.replace('/members'); return; }
      $('tm-load').hidden = true;
      if (!r.ok) { u.say($('tm-msg'), r.status === 403 ? 'This page is for the BTGM team.' : (r.data.error || 'The member list did not load. Please refresh.'), false); return; }
      $('tm-listview').hidden = false;
      S.items = r.data.items; S.canRemove = r.data.canRemove;
      igLine(r.data.instagram);
      var f = $('tm-filters'); f.replaceChildren();
      FILTERS.forEach(function (x) {
        var n = x[0] === 'all' ? S.items.length : S.items.filter(function (m) { return m.status === x[0]; }).length;
        if (!n && x[0] !== 'approved' && x[0] !== 'removed') return;
        var b = u.btn('mb-ghost', x[1] + ' (' + n + ')', function () { S.status = x[0]; [].forEach.call(f.children, function (c) { c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); }); draw(); });
        b.setAttribute('aria-pressed', S.status === x[0] ? 'true' : 'false'); f.append(b);
      });
      draw();
    });
  }

  // Her profile as the team sees it, her history, and the remove, restore and superadmin controls.
  // Draws into box (a sheet in the member space, the page itself on /members/list). again() redraws after a change.
  function detail(id, s, again) {
    var u = ui();
    s.box.append(u.el('p', 'cm-note', 'Loading...'));
    u.api('/api/team/members?id=' + encodeURIComponent(id)).then(function (r) {
      if (r.status === 401) { location.replace('/members'); return; }
      s.box.lastChild.remove();
      if (!r.ok) { s.box.append(u.el('p', 'cm-note', r.status === 403 ? 'This page is for the BTGM team.' : (r.data.error || 'That did not load.'))); return; }
      var d = r.data, m = d.member;
      if (!onPage()) s.box.append(u.el('p', 'ob-tag', 'BTGM team only'));
      s.box.append(u.profileView(d.profile));
      var facts = u.el('div', 'tm-facts');
      facts.append(u.el('p', '', m.email + ' · ' + m.statusLabel + (m.role ? ' · ' + m.role : '') + (m.pausedUntil ? ' · posting paused until ' + day(m.pausedUntil) : '')));
      facts.append(u.el('p', 'cm-note', (m.lastSeen ? 'Last visit ' + when(m.lastSeen) : 'Never signed in') + ' · ' + d.counts.posts + (d.counts.posts === 1 ? ' post' : ' posts') + ', ' + d.counts.comments + (d.counts.comments === 1 ? ' comment' : ' comments') +
        (d.counts.hiddenPosts || d.counts.hiddenComments ? ' · hidden by the team: ' + d.counts.hiddenPosts + ' posts, ' + d.counts.hiddenComments + ' comments' : '')));
      s.box.append(facts);

      s.box.append(u.el('h3', 'tm-h3', 'History'));
      var ol = u.el('ol', 'tm-hist');
      d.history.forEach(function (h) {
        var li = u.el('li');
        li.append(u.el('b', '', h.what), u.el('span', 'cm-note', day(h.at) + (h.by ? ' · by ' + h.by : '') + (h.why ? ' · ' + h.why : '')));
        ol.append(li);
      });
      s.box.append(ol);
      if (d.hiddenPosts.length) {
        s.box.append(u.el('p', 'cm-note', 'Hidden posts (the date is when she posted it):'));
        d.hiddenPosts.forEach(function (p) { var a = u.el('a', 'tm-link', day(p.at) + ': ' + (p.text || 'photo or link')); a.href = (onPage() ? '/members/home' : '') + '#post-' + p.id; a.addEventListener('click', function () { s.close(); }); s.box.append(a); });
      }
      s.box.append(u.el('p', 'cm-note', d.historyReady
        ? 'Removals, restores, pauses and hides are recorded from the day the history was switched on. Anything earlier shows only if the member list kept it.'
        : 'Removals, restores, pauses and hides aren’t recorded yet. They start once the database update for this feature runs. Until then this shows only what the member list already keeps.'));

      if (d.canDesignate) {
        var on = m.role !== 'Superadmin';
        var rb = u.el('div', 'tm-danger');
        rb.append(u.el('h3', 'tm-h3', on ? 'Make superadmin' : 'Superadmin'));
        rb.append(u.el('p', 'cm-note', on
          ? 'A superadmin can remove and restore members. Only you can name or unname superadmins.'
          : (m.name || 'She') + ' can remove and restore members. Taking the role off stops that right away.'));
        var rmsg = u.el('p', 'cm-msg'); rmsg.hidden = true;
        var rgo = u.btn(on ? 'ob-btn' : 'mb-ghost', on ? 'Make ' + (m.name || 'her') + ' a superadmin' : 'Take the superadmin role off', function () {
          if (!confirm(on ? 'Let ' + (m.name || m.email) + ' remove and restore members?' : 'Take the superadmin role off ' + (m.name || m.email) + '?')) return;
          rgo.disabled = true;
          u.api('/api/team/members', { action: on ? 'designate' : 'undesignate', id: m.id }).then(function (x) {
            rgo.disabled = false;
            if (!x.ok) { u.say(rmsg, x.data.error || 'That did not save.', false); return; }
            again();
          });
        });
        rb.append(rgo, rmsg);
        s.box.append(rb);
      }
      if (d.canRemove && (m.status === 'approved' || m.status === 'removed')) {
        var removing = m.status === 'approved';
        var box = u.el('div', 'tm-danger');
        box.append(u.el('h3', 'tm-h3', removing ? 'Remove from the network' : 'Restore access'));
        box.append(u.el('p', 'cm-note', removing
          ? 'She is signed out the next time she taps anything and a new sign-in link won’t work. She can’t be re-invited and her profile leaves the network. Her posts and comments stay unless you hide them. Nothing is emailed to her. You can restore her later.'
          : 'She can sign in again with a new link. Her profile comes back to the network. Nothing is emailed to her.'));
        var why = u.el('textarea', 'cm-sel'); why.rows = 2; why.maxLength = 500; why.placeholder = 'Reason (required, team only, goes in her history)'; why.setAttribute('aria-label', 'Reason');
        var msg = u.el('p', 'cm-msg'); msg.hidden = true;
        var go = u.btn(removing ? 'tm-remove' : 'ob-btn', removing ? 'Remove ' + (m.name || 'her') : 'Restore ' + (m.name || 'her'), function () {
          if (why.value.trim().length < 3) { u.say(msg, 'Write the reason first.', false); return; }
          if (!confirm(removing ? 'Remove ' + (m.name || m.email) + ' from the BTGM network? She loses access right away.' : 'Restore ' + (m.name || m.email) + '’s access?')) return;
          go.disabled = true;
          u.api('/api/team/members', { action: removing ? 'remove' : 'restore', id: m.id, reason: why.value }).then(function (x) {
            go.disabled = false;
            if (!x.ok) { u.say(msg, x.data.error || 'That did not save.', false); return; }
            again();
          });
        });
        box.append(why, go, msg);
        s.box.append(box);
      }
    });
  }

  // In the member space: a sheet over the Team tab.
  function open(id) {
    var u = ui(); if (!u) return;
    if (onPage()) { location.href = PAGE + '?m=' + encodeURIComponent(id); return; }
    var s = u.sheet('');
    detail(id, s, function () { s.close(); open(id); });
  }

  // On /members/list: the list, or one member when the address carries ?m=<id>.
  function start() {
    var u = ui(); if (!u || !onPage()) return;
    var id = new URLSearchParams(location.search).get('m');
    if (!id) { load(); return; }
    $('tm-load').hidden = true; $('tm-back').hidden = false;
    var box = $('tm-detail'); box.hidden = false;
    (function show() { box.replaceChildren(); detail(id, { box: box, close: function () {} }, show); })();
  }

  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'tm-q') { S.q = e.target.value; draw(); } });
  window.BTGMTeam = { load: load, open: open, start: start };
})();
