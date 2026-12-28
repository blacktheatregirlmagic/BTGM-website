// BTGM Community: the Feed, channels, posting threads, member profiles, alerts and moderation.
// Brief: Notion "BTGM Community: Feature Brief (approved Dec 6, 2026)". Loaded by /members/home.
// home.html calls BTGMCommunity.init(me) once the member is signed in.
(function () {
  'use strict';
  var S = { me: null, channels: [], myRegions: [], profile: null, opts: null, guidelines: true, muted: null,
    feed: { channel: 'all', view: 'mine', next: '', phase: 'mine', busy: false, done: false }, alerts: null };
  var CROWN = '/assets/app/icon-192.png';
  var VIS_LABEL = { team: 'Only me and the BTGM team', regions: 'Members in my regions', all: 'All members' };
  var REACT = [['applause', '👏', 'Applause'], ['crown', '👑', 'Crown'], ['heart', '❤️', 'Heart']];
  var BGS = ['lavender', 'mint', 'gold', 'night'];
  var MAX_MEDIA = 20; // photos and files on one post or comment (the server keeps the same limit)
  var PICK_ALL = 'image/*,video/*,audio/*,application/pdf';
  function isAV(type) { return /^(video|audio)\//.test(type || ''); }
  function fileLabel(m) { return /^video/.test(m.type) ? 'Video' : /^audio/.test(m.type) ? 'Audio' : 'PDF'; }

  // ---- small helpers -------------------------------------------------------------
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(cls, text, fn, label) { var b = el('button', cls, text); b.type = 'button'; if (label) b.setAttribute('aria-label', label); if (fn) b.addEventListener('click', fn); return b; }
  function api(path, body) {
    var o = body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    return fetch(path, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); })
      .catch(function () { return { ok: false, status: 0, data: { error: 'You seem to be offline. Please try again.' } }; });
  }
  function say(node, text, good) { node.textContent = text; node.style.color = good ? '#5DBB6B' : '#F0544F'; node.hidden = !text; }
  function ago(t) {
    var s = (Date.now() - Date.parse(t)) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h';
    if (s < 604800) return Math.floor(s / 86400) + 'd';
    return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function initials(n) { return String(n || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w[0] || ''; }).join('').toUpperCase(); }
  function avatar(a, small) {
    var b = btn('cm-av' + (small ? ' sm' : ''), '', function () { if (a.id) openProfile(a.id); }, 'Open ' + a.name + '’s profile');
    if (a.photo) { var i = el('img'); i.src = a.photo; i.alt = ''; i.loading = 'lazy'; b.append(i); } else b.textContent = initials(a.name);
    return b;
  }
  // Text with links made clickable. Never inserts HTML.
  // Tagged members (@[Name](member:id)) become buttons that open her profile.
  function richText(node, s) {
    var re = /https?:\/\/[^\s<>"']+|@\[([^\]\n]{1,80})\]\(member:([0-9a-f-]{36})\)/gi, last = 0, m;
    s = String(s || '');
    while ((m = re.exec(s))) {
      node.append(document.createTextNode(s.slice(last, m.index)));
      if (m[1]) {
        node.append(mentionBtn(m[1], m[2]));
        last = m.index + m[0].length;
        continue;
      }
      var u = m[0].replace(/[),.;!?]+$/, '');
      var a = el('a', '', u); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; node.append(a);
      last = m.index + u.length;
      re.lastIndex = last;
    }
    node.append(document.createTextNode(s.slice(last)));
    return node;
  }
  function mentionBtn(name, id) { return btn('cm-mention', '@' + name, function (e) { e.stopPropagation(); openProfile(id); }, 'Open ' + name + '’s profile'); }
  function plainText(s) { return String(s || '').replace(/@\[([^\]\n]{1,80})\]\(member:[0-9a-f-]{36}\)/gi, '@$1'); }
  // @mentions in a text box: type @ and part of a name, then tap a member. The box shows "@Name";
  // t.btgmBody() returns the text with each picked name tagged with that member's id.
  function mentionable(t) {
    var picked = [], list = el('div', 'cm-mlist'), timer = null, seq = 0;
    list.hidden = true; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Members to mention');
    function hide() { list.hidden = true; list.replaceChildren(); }
    function current() {
      var upto = t.value.slice(0, t.selectionStart == null ? t.value.length : t.selectionStart);
      var m = upto.match(/(^|\s)@([^\s@\[\]()]{1,30}(?: [^\s@\[\]()]{0,30})?)$/);
      return m ? { q: m[2], start: upto.length - m[2].length - 1 } : null;
    }
    function choose(a, c) {
      var name = String(a.name || '').replace(/[\[\]()\n]/g, '').trim();
      var end = c.start + 1 + c.q.length;
      t.value = t.value.slice(0, c.start) + '@' + name + ' ' + t.value.slice(end);
      var pos = c.start + name.length + 2; t.focus(); try { t.setSelectionRange(pos, pos); } catch (e) {}
      if (!picked.some(function (p) { return p.id === a.id; })) picked.push({ id: a.id, name: name });
      hide(); t.dispatchEvent(new Event('input', { bubbles: true }));
    }
    t.addEventListener('input', function () {
      var c = current(); clearTimeout(timer);
      if (!c || !c.q.trim()) { hide(); return; }
      var my = ++seq;
      timer = setTimeout(function () {
        api('/api/community/profile?mention=' + encodeURIComponent(c.q.trim())).then(function (r) {
          if (my !== seq) return;
          var items = (r.ok && r.data.items) || [];
          if (!items.length) { hide(); return; }
          if (list.previousSibling !== t) t.after(list);
          list.replaceChildren(); list.hidden = false;
          items.forEach(function (a) {
            var b = btn('cm-mopt', '', function () { choose(a, c); }); b.setAttribute('role', 'option');
            var av = el('span', 'cm-av sm');
            if (a.photo) { var i = el('img'); i.src = a.photo; i.alt = ''; av.append(i); } else av.textContent = initials(a.name);
            b.append(av, document.createTextNode(a.name)); list.append(b);
          });
        });
      }, 180);
    });
    t.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
    t.addEventListener('blur', function () { setTimeout(hide, 250); });
    t.btgmBody = function () {
      var s = t.value;
      picked.slice().sort(function (a, b) { return b.name.length - a.name.length; }).forEach(function (p) {
        s = s.split('@' + p.name).join('\u0000' + p.id + '\u0000');
      });
      picked.forEach(function (p) { s = s.split('\u0000' + p.id + '\u0000').join('@[' + p.name + '](member:' + p.id + ')'); });
      return s;
    };
    t.btgmReset = function () { picked.length = 0; hide(); };
    // Start from saved text: tagged names show as "@Name" and stay tagged.
    t.btgmSeed = function (saved) {
      t.value = String(saved || '').replace(/@\[([^\]\n]{1,80})\]\(member:([0-9a-f-]{36})\)/gi, function (all, name, id) {
        if (!picked.some(function (p) { return p.id === id; })) picked.push({ id: id, name: name });
        return '@' + name;
      });
    };
    return t;
  }
  function fadeIn(img) { if (img.complete) img.classList.add('in'); else img.addEventListener('load', function () { img.classList.add('in'); }); img.addEventListener('error', function () { img.classList.add('in', 'err'); }); }
  // Watermark: the viewing member's full name, tiled faintly over the Feed, posting threads and the photo viewer,
  // so a screenshot that leaves BTGM shows who took it. It sits above the content and never takes taps.
  var wmUrl = '';
  function watermark(node) {
    if (!node || !S.me || !S.me.name) return node;
    if (!wmUrl) {
      var n = String(S.me.name).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="280" height="170">' +
        '<text x="140" y="85" text-anchor="middle" transform="rotate(-24 140 85)" font-family="Helvetica,Arial,sans-serif" font-size="15" font-weight="600" ' +
        'fill="#fff" fill-opacity=".09" stroke="#000" stroke-opacity=".09" stroke-width=".6">' + n + '</text></svg>';
      wmUrl = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
    }
    node.classList.add('cm-wm'); node.style.setProperty('--wm', wmUrl);
    return node;
  }
  function chanName(id) { var c = S.channels.find(function (x) { return x.id === id; }); return c ? c.name : ''; }
  function sheet(title) {
    var wrap = el('div', 'cm-sheet'), inner = el('div', 'cm-sheet-in');
    wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true');
    var close = function () { wrap.remove(); document.body.style.overflow = ''; };
    inner.append(btn('cm-x', '×', close, 'Close'));
    if (title) inner.append(el('h2', '', title));
    wrap.append(inner);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
    document.body.append(wrap); document.body.style.overflow = 'hidden';
    return { box: inner, close: close };
  }

  // ---- files: photos are resized on the phone before upload, so the Feed stays fast on cellular ----
  function resize(file) {
    return new Promise(function (res) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) && !/heic|heif/i.test(file.type)) return res({ blob: file, type: file.type, w: 0, h: 0 });
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function () {
        var max = 1600, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        c.toBlob(function (b) { res({ blob: b || file, type: b ? 'image/jpeg' : file.type, w: c.width, h: c.height }); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(u); res({ blob: file, type: file.type, w: 0, h: 0 }); };
      img.src = u;
    });
  }
  function upload(file, profilePhoto) {
    return resize(file).then(function (r) {
      if (isAV(r.type) ? r.blob.size > 50 * 1024 * 1024 : r.blob.size > 10 * 1024 * 1024) throw new Error(file.name + ' is over ' + (isAV(r.type) ? '50' : '10') + ' MB.');
      return api('/api/community/upload', { type: r.type, size: r.blob.size, profilePhoto: !!profilePhoto }).then(function (x) {
        if (!x.ok) throw new Error(x.data.error || 'That file did not upload.');
        return fetch(x.data.url, { method: 'PUT', body: r.blob, headers: { 'Content-Type': r.type, 'x-upsert': 'false', apikey: x.data.apikey } }).then(function (up) {
          if (!up.ok) throw new Error(file.name + ' did not upload. Please try again.');
          return { path: x.data.path, type: r.type, name: file.name, w: r.w, h: r.h, preview: URL.createObjectURL(r.blob) };
        });
      });
    });
  }
  // A row of picked files with remove buttons. Returns { node, list, pick(accept), busy() }.
  // Files keep the order she picked them in, even though they upload side by side.
  function attachments(msg, start) {
    var items = (start || []).map(function (m) { return { m: { path: m.path, type: m.type, name: m.name, w: m.w, h: m.h, preview: m.url } }; });
    var list = [], node = el('div', 'cm-thumbs');
    function sync() { list.length = 0; items.forEach(function (it) { if (it.m) list.push(it.m); }); }
    function pending() { return items.filter(function (it) { return !it.m; }).length; }
    function draw() {
      sync(); node.replaceChildren();
      items.forEach(function (it) {
        var t = el('div', 'cm-thumb');
        if (!it.m) { t.textContent = 'Uploading...'; node.append(t); return; }
        var m = it.m;
        if (/^image/.test(m.type)) { var im = el('img'); im.src = m.preview; im.alt = ''; t.append(im); }
        else t.append(el('span', '', fileLabel(m) + '\n' + (m.name || '')));
        t.append(btn('', '×', function () { items.splice(items.indexOf(it), 1); draw(); }, 'Remove ' + (m.name || 'file')));
        node.append(t);
      });
    }
    function pick(accept) {
      var inp = el('input'); inp.type = 'file'; inp.accept = accept || PICK_ALL; inp.multiple = true;
      inp.addEventListener('change', function () {
        var room = Math.max(0, MAX_MEDIA - items.length), chosen = [].slice.call(inp.files);
        var files = chosen.slice(0, room);
        if (chosen.length > files.length) say(msg, 'One post can hold up to ' + MAX_MEDIA + ' photos and files. ' + (files.length ? 'I added the first ' + files.length + '.' : 'Remove one to add another.'), false);
        files.forEach(function (f) {
          var it = { m: null }; items.push(it);
          upload(f).then(function (m) { it.m = m; }).catch(function (e) { items.splice(items.indexOf(it), 1); say(msg, e.message, false); }).then(draw);
        });
        draw();
      });
      inp.click();
    }
    if (items.length) draw();
    return { node: node, list: list, pick: pick, busy: function () { return pending() > 0; }, clear: function () { items.length = 0; draw(); } };
  }

  // ---- gallery ------------------------------------------------------------------------
  // Full-screen photo viewer: swipe on a phone, arrows or the arrow keys on a computer, Esc or × to close.
  function gallery(imgs, start) {
    var idx = Math.max(0, Math.min(start || 0, imgs.length - 1));
    var g = el('div', 'cm-gal'), top = el('div', 'cm-gal-top'), count = el('span', 'cm-gal-count');
    g.setAttribute('role', 'dialog'); g.setAttribute('aria-modal', 'true'); g.setAttribute('aria-label', 'Photos');
    var track = el('div', 'cm-gal-track');
    imgs.forEach(function (m, i) {
      var f = el('figure'), im = el('img');
      im.alt = m.name || ('Photo ' + (i + 1)); im.decoding = 'async'; im.draggable = false;
      if (Math.abs(i - idx) > 1) im.loading = 'lazy';
      im.src = m.url; f.append(im); track.append(f);
    });
    var prev = btn('cm-gal-nav prev', '‹', function () { go(idx - 1); }, 'Previous photo');
    var next = btn('cm-gal-nav next', '›', function () { go(idx + 1); }, 'Next photo');
    function show() {
      count.textContent = imgs.length > 1 ? (idx + 1) + ' of ' + imgs.length : '';
      prev.hidden = imgs.length < 2 || idx === 0; next.hidden = imgs.length < 2 || idx === imgs.length - 1;
    }
    function go(i, instant) {
      idx = Math.max(0, Math.min(i, imgs.length - 1));
      track.scrollTo({ left: idx * track.clientWidth, behavior: instant ? 'auto' : 'smooth' });
      show();
    }
    var t = 0;
    track.addEventListener('scroll', function () {
      clearTimeout(t);
      t = setTimeout(function () { var i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth)); if (i !== idx) { idx = i; show(); } }, 60);
    });
    function onKey(e) {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
    }
    function onResize() { go(idx, true); }
    function close() {
      g.remove(); document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onResize);
    }
    var x = btn('cm-x', '×', close, 'Close photos');
    top.append(count, x);
    g.append(top, track, prev, next); watermark(g); document.body.append(g); document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey); window.addEventListener('resize', onResize);
    show();
    requestAnimationFrame(function () { go(idx, true); x.focus({ preventScroll: true }); });
    return { close: close, go: go };
  }
  // Two or more photos in a post: swipe through them right in the Feed (arrows on a computer), tap one for full screen.
  function swiper(imgs) {
    var idx = 0, t = 0;
    var box = el('div', 'cm-swipe'), track = el('div', 'cm-swipe-track'), count = el('span', 'cm-swipe-count'), dots = el('div', 'cm-swipe-dots');
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', imgs.length + ' photos'); dots.setAttribute('aria-hidden', 'true');
    // The first photo sets the frame, between Instagram's tallest (4:5) and widest (1.91:1), so nothing jumps while swiping.
    function frame(w, h) { if (w && h) track.style.aspectRatio = Math.max(0.8, Math.min(1.91, w / h)); }
    frame(imgs[0].w, imgs[0].h);
    var pics = imgs.map(function (m, i) {
      var b = btn('', '', function () { gallery(imgs, i); }, 'Open photo ' + (i + 1) + ' of ' + imgs.length);
      var im = el('img'); im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; im.draggable = false;
      if (!i) im.addEventListener('load', function () { frame(im.naturalWidth, im.naturalHeight); });
      im.src = m.url; fadeIn(im); b.append(im); track.append(b); dots.append(el('i'));
      return im;
    });
    var prev = btn('cm-gal-nav prev', '‹', function () { go(idx - 1); }, 'Previous photo');
    var next = btn('cm-gal-nav next', '›', function () { go(idx + 1); }, 'Next photo');
    function show() {
      count.textContent = (idx + 1) + '/' + imgs.length;
      prev.hidden = idx === 0; next.hidden = idx === imgs.length - 1;
      Array.prototype.forEach.call(dots.children, function (d, i) { d.className = i === idx ? 'on' : ''; });
      if (idx && pics[idx + 1]) pics[idx + 1].loading = 'eager'; // the next one is ready before she gets there
    }
    function go(i) {
      idx = Math.max(0, Math.min(i, imgs.length - 1));
      track.scrollTo({ left: idx * track.clientWidth, behavior: 'smooth' });
      show();
    }
    track.addEventListener('scroll', function () {
      clearTimeout(t);
      t = setTimeout(function () { var i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth)); if (i !== idx) { idx = i; show(); } }, 60);
    });
    box.append(track, count, prev, next); show();
    var out = document.createDocumentFragment(); out.append(box, dots);
    return out;
  }
  function mediaBlock(media, onReportFile, mini) {
    var frag = document.createDocumentFragment();
    var imgs = media.filter(function (m) { return /^image/.test(m.type) && m.url; });
    var vids = media.filter(function (m) { return /^video/.test(m.type); });
    var auds = media.filter(function (m) { return /^audio/.test(m.type); });
    var docs = media.filter(function (m) { return m.type === 'application/pdf'; });
    if (imgs.length > 1 && !mini) frag.append(swiper(imgs));
    else if (imgs.length) {
      var grid = el('div', mini ? 'cm-mini' : 'cm-grid cm-g1');
      imgs.slice(0, 6).forEach(function (m, i) {
        var b = btn('', '', function () { gallery(imgs, i); }, 'Open photo ' + (i + 1) + ' of ' + imgs.length);
        if (!mini && m.w && m.h) b.style.aspectRatio = Math.max(0.6, m.w / m.h);
        var im = el('img'); im.src = m.url; im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; fadeIn(im); b.append(im);
        grid.append(b);
      });
      frag.append(grid);
    }
    vids.forEach(function (v) {
      var w = el('div', mini ? 'cm-video mini' : 'cm-video');
      if (v.url) {
        var vd = el('video'); vd.controls = true; vd.preload = 'metadata'; vd.playsInline = true; vd.setAttribute('playsinline', '');
        vd.setAttribute('controlsList', 'nodownload'); vd.src = v.url; vd.setAttribute('aria-label', v.name || 'Video');
        w.append(vd);
      } else w.append(el('p', 'cm-note', 'This video isn’t available anymore.'));
      frag.append(w);
    });
    if (auds.length) {
      var abox = el('div', 'cm-files');
      auds.forEach(function (a) {
        var row = el('div', 'cm-file cm-audio');
        var head = el('div', 'cm-audio-head'); head.append(el('span', 'pdf aud', 'Audio'), el('span', 'cm-audio-name', a.name || 'Audio'));
        if (onReportFile) head.append(btn('cm-link', 'Report file', onReportFile));
        row.append(head);
        if (a.url) { var au = el('audio'); au.controls = true; au.preload = 'none'; au.src = a.url; au.setAttribute('controlsList', 'nodownload'); au.setAttribute('aria-label', a.name || 'Audio'); row.append(au); }
        abox.append(row);
      });
      frag.append(abox);
    }
    if (docs.length) {
      var box = el('div', 'cm-files');
      docs.forEach(function (d) {
        var row = el('div', 'cm-file'); row.append(el('span', 'pdf', 'PDF'));
        if (d.url) { var a = el('a', '', d.name || 'Document'); a.href = d.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; row.append(a); }
        else row.append(el('span', '', d.name || 'Document'));
        if (onReportFile) row.append(btn('cm-link', 'Report file', onReportFile));
        box.append(row);
      });
      frag.append(box);
    }
    return frag;
  }
  // small: the post already shows its own photos, so a link with no picture of its own is one line, not a big tile.
  function linkCard(l, small) {
    if (!l || !l.url) return null;
    if (small && !l.image) return linkLine(l);
    var a = el('a', 'cm-lc'); a.href = l.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    if (l.video && l.video.embed) {
      var wrap = el('div', 'cm-lc-img');
      if (l.image) { var im = el('img'); im.src = l.image; im.alt = ''; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer'; fadeIn(im); wrap.append(im); }
      else { wrap.className = 'cm-lc-tile'; var ci = el('img'); ci.src = CROWN; ci.alt = ''; wrap.append(ci, el('b', '', l.video.provider + ' video')); wrap.style.position = 'relative'; }
      var play = el('button', 'cm-play'); play.type = 'button'; play.setAttribute('aria-label', 'Play video'); play.append(el('span'));
      play.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        var f = el('iframe', 'cm-embed' + (/TikTok|Instagram/.test(l.video.provider) ? ' tall' : ''));
        f.src = l.video.embed; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.title = l.title || 'Video';
        f.referrerPolicy = 'strict-origin-when-cross-origin';
        wrap.replaceWith(f);
      });
      wrap.append(play); a.append(wrap);
    } else if (l.image) {
      var w2 = el('div', 'cm-lc-img'), i2 = el('img'); i2.src = l.image; i2.alt = ''; i2.loading = 'lazy'; i2.referrerPolicy = 'no-referrer'; fadeIn(i2);
      i2.addEventListener('error', function () { w2.replaceWith(tileFor(l)); });
      w2.append(i2); a.append(w2);
    } else a.append(tileFor(l));
    var t = el('div', 'cm-lc-txt'); t.append(el('span', 'cm-lc-site', l.site || ''), el('span', 'cm-lc-title', l.title || l.url)); a.append(t);
    return a;
  }
  function linkLine(l) {
    var row = el('div', 'cm-ll'), a = el('a', '', (l.title || l.site || l.url) + ' ↗');
    a.href = l.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    if (l.video && l.video.embed) {
      var play = btn('cm-link', '▶ Play here', function () {
        var f = el('iframe', 'cm-embed' + (/TikTok|Instagram/.test(l.video.provider) ? ' tall' : ''));
        f.src = l.video.embed; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.title = l.title || 'Video';
        f.referrerPolicy = 'strict-origin-when-cross-origin';
        row.before(f); play.remove();
      });
      row.append(play);
    }
    row.append(a);
    return row;
  }
  function tileFor(l) { var t = el('div', 'cm-lc-tile'), i = el('img'); i.src = CROWN; i.alt = ''; t.append(i, el('b', '', l.title || l.site || 'Link')); return t; }

  // ---- reports and moderation menus ------------------------------------------------------
  function report(kind, id, file) {
    var s = sheet(file ? 'Report this file' : 'Report this ' + kind);
    s.box.append(el('p', 'cm-note', 'Tell the BTGM team what’s wrong. The member won’t be told who reported it.'));
    var t = el('textarea'); t.maxLength = 500; t.placeholder = 'What happened? (optional)'; t.className = 'cm-sel'; t.style.minHeight = '90px'; t.style.width = '100%';
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    var send = btn('cm-btn', 'Send report', function () {
      send.disabled = true;
      api('/api/community/report', { kind: kind, id: id, file: !!file, reason: t.value }).then(function (r) {
        if (r.ok) { s.box.replaceChildren(btn('cm-x', '×', s.close, 'Close'), el('h2', '', 'Thank you'), el('p', 'cm-note', 'The BTGM team will take a look.')); }
        else { say(msg, r.data.error || 'That did not send.', false); send.disabled = false; }
      });
    });
    s.box.append(t, send, msg);
  }
  function mod(action, kind, id, done) {
    api('/api/community/mod', { action: action, kind: kind, id: id }).then(function (r) { if (r.ok) done && done(); else alert(r.data.error || 'That did not save.'); });
  }
  function muteSheet(member) {
    var s = sheet('Pause ' + member.name + '’s posting');
    s.box.append(el('p', 'cm-note', 'She can still read everything. She can’t post, comment or upload until the pause ends.'));
    var why = el('input', 'cm-sel'); why.placeholder = 'Reason (team only, goes in her history)'; why.maxLength = 500; s.box.append(why);
    [['3', '3 days'], ['7', '7 days'], ['30', '30 days'], ['0', 'Until the team lifts it']].forEach(function (o) {
      s.box.append(btn('cm-ghost', o[1], function () {
        api('/api/community/mod', { action: 'mute', member: member.id, days: +o[0], reason: why.value }).then(function (r) { if (r.ok) { s.close(); } else alert(r.data.error || 'That did not save.'); });
      }));
    });
  }
  function menu(anchor, items) {
    var old = document.querySelector('.cm-menu'); if (old) old.remove();
    var m = el('div', 'cm-menu'); m.setAttribute('role', 'menu');
    items.forEach(function (it) { if (it) { var b = btn('', it[0], function () { m.remove(); it[1](); }); b.setAttribute('role', 'menuitem'); m.append(b); } });
    anchor.append(m);
    setTimeout(function () { document.addEventListener('click', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', off); } }); }, 0);
  }

  // ---- threads (Feed posts and Opportunity Board postings) ------------------------------------
  function thread(box, kind, id, opts) {
    opts = opts || {};
    box.className = 'cm-thread';
    if (kind === 'posting' && !box.closest('.cm-wm')) watermark(box);
    var list = el('div', ''); list.style.cssText = 'display:flex;flex-direction:column;gap:10px';
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    var replyTo = null, replyLine = el('div', 'cm-replying'); replyLine.hidden = true;
    var form = el('div', 'cm-cform');
    var t = el('textarea'); t.placeholder = kind === 'posting' ? 'Ask or answer a question about this posting' : 'Write a comment'; t.maxLength = 2000; t.setAttribute('aria-label', t.placeholder);
    mentionable(t);
    t.addEventListener('input', function () { t.style.height = 'auto'; t.style.height = Math.min(220, t.scrollHeight + 2) + 'px'; });
    var files = attachments(msg);
    var row = el('div', 'cm-row');
    var attach = btn('cm-link', '+ Photo, video or file', function () { files.pick(); });
    var send = btn('cm-btn', 'Post', function () {
      if (files.busy()) { say(msg, 'Wait for your files to finish uploading.', false); return; }
      if (!t.value.trim() && !files.list.length) return;
      send.disabled = true;
      api('/api/community/comments', { kind: kind, id: id, body: t.btgmBody(), reply_to: replyTo && replyTo.id, media: files.list.map(function (m) { return { path: m.path, type: m.type, name: m.name, w: m.w, h: m.h }; }) }).then(function (r) {
        send.disabled = false;
        if (!r.ok) { say(msg, r.data.error || 'That did not post.', false); if (r.status === 403 && !S.guidelines) guidelines(); return; }
        var wasReply = replyTo;
        t.value = ''; t.btgmReset(); t.style.height = ''; files.clear(); setReply(null); msg.hidden = true;
        if (wasReply && r.data.item) r.data.item.replyTo = (wasReply.author.name || '').split(' ')[0];
        var empty = list.querySelector(':scope > .cm-note'); if (empty) empty.remove();
        list.append(comment(r.data.item));
        if (bell.auto) bell.auto();
        if (opts.onCount) opts.onCount(1);
      });
    });
    row.append(attach, send);
    form.append(replyLine, t, files.node, row, msg);
    var bell = followBell(kind, id), bellRow = el('div', 'cm-row'); bellRow.style.justifyContent = 'flex-end'; bellRow.append(bell); box.append(bellRow);
    if (kind === 'posting') box.append(el('p', 'cm-note', 'Members answer each other here. BTGM marks answers it has checked as “Confirmed by BTGM.” Files shared here clear out 7 days after the audition.'));
    box.append(list, form);
    function setReply(c) {
      replyTo = c; replyLine.replaceChildren();
      if (!c) { replyLine.hidden = true; return; }
      replyLine.append(document.createTextNode('Replying to ' + c.author.name.split(' ')[0]), btn('cm-link', 'Cancel', function () { setReply(null); }));
      replyLine.hidden = false; t.focus();
    }
    function comment(c) {
      var w = el('div', 'cm-c' + (c.confirmed ? ' conf' : '') + (c.hidden ? ' hid' : ''));
      w.append(avatar(c.author, true));
      var col = el('div', ''); col.style.cssText = 'flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:4px';
      var b = el('div', 'cm-cbox');
      var top = el('div', ''); var nm = btn('cm-name', c.author.name, function () { if (c.author.id) openProfile(c.author.id); }); nm.style.fontSize = '14px'; top.append(nm);
      if (c.author.team) top.append(el('span', 'cm-tag', 'BTGM'));
      if (c.confirmed) top.append(el('span', 'cm-tag ok', 'Confirmed by BTGM'));
      if (c.pinned) top.append(el('span', 'cm-tag', 'Pinned'));
      if (c.hidden) top.append(el('span', 'cm-tag red', 'Hidden'));
      b.append(top);
      if (c.replyTo) b.append(el('span', 'cm-meta', 'Replying to ' + c.replyTo));
      if (c.body) b.append(richText(el('div', 'cm-cbody'), c.body));
      if (c.media && c.media.length) b.append(mediaBlock(c.media, function () { report('comment', c.id, true); }, true));
      if (c.cleared) b.append(el('span', 'cm-meta', 'Files cleared after the audition.'));
      var acts = el('div', 'cm-cacts');
      acts.append(el('span', 'cm-meta', ago(c.at)));
      acts.append(btn('', 'Reply', function () { setReply(c); }));
      if (!c.mine) acts.append(btn('', 'Report', function () { report('comment', c.id); }));
      if (c.mine || S.me.isTeam) acts.append(btn('', 'Remove', function () {
        if (!confirm('Remove this comment?')) return;
        api('/api/community/comments', { delete: c.id }).then(function (r) { if (r.ok) { w.remove(); if (opts.onCount) opts.onCount(-1); } });
      }));
      if (S.me.isTeam) {
        acts.append(btn('', c.confirmed ? 'Unconfirm' : 'Confirm', function () { mod(c.confirmed ? 'unconfirm' : 'confirm', 'comment', c.id, reload); }));
        acts.append(btn('', c.pinned ? 'Unpin' : 'Pin', function () { mod(c.pinned ? 'unpin' : 'pin', 'comment', c.id, reload); }));
        acts.append(btn('', c.hidden ? 'Unhide' : 'Hide', function () { mod(c.hidden ? 'unhide' : 'hide', 'comment', c.id, reload); }));
        if (!c.mine && c.author.id) acts.append(btn('', 'Pause member', function () { muteSheet(c.author); }));
      }
      col.append(b, acts); w.append(col);
      return w;
    }
    function reload() {
      list.replaceChildren(el('p', 'cm-note', 'Loading...'));
      api('/api/community/comments?kind=' + kind + '&id=' + encodeURIComponent(id)).then(function (r) {
        list.replaceChildren();
        if (!r.ok) { say(msg, r.data.error || 'Comments did not load.', false); return; }
        if (!r.data.items.length) list.append(el('p', 'cm-note', kind === 'posting' ? 'No questions yet. Ask the first one.' : 'No comments yet.'));
        r.data.items.forEach(function (c) { list.append(comment(c)); });
      });
    }
    reload();
    if (opts.focus) setTimeout(function () { t.focus(); }, 50);
  }
  // Called by the Opportunity Board for each posting in the member space
  window.BTGMThread = function (it, box) {
    var n = it.threadCount || 0, open = false, inner = el('div');
    var b = btn('cm-ghost', '', function () {
      open = !open; inner.hidden = !open; b.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open && !inner.dataset.loaded) { inner.dataset.loaded = '1'; thread(inner, 'posting', it.id, { onCount: function (d) { n += d; label(); } }); }
    });
    function label() { b.textContent = 'Member thread' + (n ? ' · ' + n : '') + (n === 1 ? ' comment' : n ? ' comments' : ': ask or answer'); }
    label(); b.setAttribute('aria-expanded', 'false'); inner.hidden = true;
    box.append(b, inner);
    box.btgmOpen = function () { if (!open) b.click(); };
  };

  // ---- Feed --------------------------------------------------------------------------
  // Edit her own post: the words, the link and the photos. Comments and reactions stay; nobody is alerted.
  function editPost(p, card) {
    var s = sheet('Edit post');
    var f = el('div', 'cm-form');
    var t = mentionable(el('textarea')); t.maxLength = 3000; t.setAttribute('aria-label', 'Your post'); t.rows = 6;
    t.btgmSeed(p.body);
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    var files = attachments(msg, p.media || []);
    var row = el('div', 'cm-row');
    if (!p.reshare) row.append(btn('cm-link', '+ Photos or video', function () { files.pick('image/*,video/*'); }), btn('cm-link', '+ Audio or PDF', function () { files.pick('audio/*,application/pdf'); }));
    row.append(el('span', 'cm-spacer'));
    var save = btn('cm-btn', 'Save', function () {
      if (files.busy()) { say(msg, 'Wait for the upload to finish.', false); return; }
      save.disabled = true;
      api('/api/community/feed', { edit: p.id, body: t.btgmBody(), media: files.list.map(function (m) { return { path: m.path, type: m.type, name: m.name, w: m.w, h: m.h }; }) }).then(function (r) {
        save.disabled = false;
        if (!r.ok) { say(msg, r.data.error || 'That did not save.', false); return; }
        var fresh = postCard(r.data.item); card.replaceWith(fresh); s.close();
      });
    });
    row.append(save);
    f.append(t, files.node, row, msg, el('p', 'cm-note', 'Comments and reactions stay. The post shows “Edited.” Nobody gets an alert, except anyone you newly @mention.'));
    s.box.append(f);
    setTimeout(function () { t.focus(); }, 50);
  }
  function postCard(p, nested) {
    var c = el('article', nested ? '' : 'cm-card cm-post');
    c.dataset.post = p.id;
    if (p.removed) { var r0 = el('p', 'cm-note', 'This post is no longer available.'); r0.style.padding = '12px'; c.append(r0); return c; }
    var head = el('div', 'cm-head');
    head.append(avatar(p.author));
    var who = el('div', 'cm-who'); var nmRow = el('div');
    nmRow.append(btn('cm-name', p.author.name, function () { if (p.author.id) openProfile(p.author.id); }));
    if (p.author.team) nmRow.append(el('span', 'cm-tag', 'BTGM'));
    if (p.pinned && !nested) nmRow.append(el('span', 'cm-tag', 'Pinned'));
    if (p.hidden) nmRow.append(el('span', 'cm-tag red', 'Hidden'));
    if (p.instagram) nmRow.append(el('span', p.instagramBy ? 'cm-tag as-is' : 'cm-tag', p.instagramBy ? 'From @' + p.instagramBy + ' on Instagram' : 'From Instagram'));
    if (p.saved && !nested) nmRow.append(el('span', 'cm-tag', 'Saved'));
    who.append(nmRow, el('span', 'cm-meta', [chanName(p.channel), ago(p.at), p.edited ? 'Edited' : ''].filter(Boolean).join(' · ')));
    head.append(who);
    if (!nested) {
      var more = btn('cm-icon', '⋯', function (e) {
        e.stopPropagation();
        var items = [
          ['Share to another channel', function () { reshare(p); }],
          [p.saved ? 'Remove from saved' : 'Save for later', function () { toggleSave(p, c); }],
          !p.mine ? ['Report post', function () { report('post', p.id); }] : null,
          !p.mine && p.author.id && !p.author.team ? [p.authorMode === 'block' ? 'Unblock ' + p.author.name.split(' ')[0] : p.authorMode === 'mute' ? 'Unmute ' + p.author.name.split(' ')[0] : 'Mute or block ' + p.author.name.split(' ')[0], function () {
            blockSheet({ id: p.author.id, name: p.author.name, mode: p.authorMode }, function () { reloadFeed(); });
          }] : null,
          p.mine && (!p.hidden || S.me.isTeam) ? ['Edit post', function () { if (!S.guidelines) { guidelines(function () { editPost(p, c); }); return; } editPost(p, c); }] : null,
          (p.mine || S.me.isTeam) ? ['Remove post', function () { if (confirm('Remove this post and its comments?')) api('/api/community/feed', { delete: p.id }).then(function (r) { if (r.ok) c.remove(); }); }] : null,
        ];
        if (S.me.isTeam) {
          items.push([p.pinned ? 'Unpin' : 'Pin to the top', function () { mod(p.pinned ? 'unpin' : 'pin', 'post', p.id, reloadFeed); }]);
          items.push([p.hidden ? 'Unhide' : 'Hide from members', function () { mod(p.hidden ? 'unhide' : 'hide', 'post', p.id, reloadFeed); }]);
          if (!p.mine && p.author.id) items.push(['Pause this member’s posting', function () { muteSheet(p.author); }]);
        }
        menu(c, items);
      }, 'More options');
      head.append(more);
    }
    c.append(head);
    if (p.bg && p.body) c.append(richText(el('div', 'cm-bg cm-bg-' + p.bg), p.body));
    else if (p.body) c.append(richText(el('div', 'cm-body'), p.body));
    if (p.media && p.media.length) c.append(mediaBlock(p.media, function () { report('post', p.id, true); }));
    if (p.poll && !nested) c.append(pollBlock(p, c));
    var lc = linkCard(p.link, !!(p.media || []).some(function (m) { return /^image/.test(m.type) && m.url; })); if (lc) c.append(lc);
    if (p.reshare) { var rs = el('div', 'cm-reshare'); rs.append(postCard(p.reshare, true)); c.append(rs); }
    if (nested) return c;
    var acts = el('div', 'cm-acts');
    REACT.forEach(function (rx) {
      var on = (p.myReactions || []).indexOf(rx[0]) > -1;
      var b = btn('cm-react', '', function () {
        b.disabled = true;
        api('/api/community/react', { post: p.id, kind: rx[0], on: !on }).then(function (r) {
          b.disabled = false; if (!r.ok) return;
          p.reactions = r.data.reactions; p.myReactions = r.data.myReactions;
          var fresh = postCard(p); c.replaceWith(fresh);
        });
      }, rx[2]);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.append(document.createTextNode(rx[1])); var n = (p.reactions || {})[rx[0]] || 0; if (n) b.append(el('b', '', n));
      acts.append(b);
    });
    acts.append(el('span', 'cm-spacer'));
    var tbox = el('div'); tbox.hidden = true;
    var count = p.comments || 0;
    var cb = btn('cm-link', '', function () {
      tbox.hidden = !tbox.hidden;
      if (!tbox.hidden && !tbox.dataset.loaded) { tbox.dataset.loaded = '1'; thread(tbox, 'post', p.id, { focus: true, onCount: function (d) { count += d; lbl(); } }); }
    });
    function lbl() { cb.textContent = count ? count + (count === 1 ? ' comment' : ' comments') : 'Comment'; }
    lbl(); acts.append(cb);
    c.append(acts, tbox);
    c.openThread = function () { if (tbox.hidden) cb.click(); };
    return c;
  }
  function postingTile(x, small) {
    var b = el('button', 'cm-pc'); b.type = 'button';
    var i = el('img'); i.src = CROWN; i.alt = ''; b.append(i);
    var t = el('div', 't');
    if (!small) t.append(el('span', 'k', (x.featured ? 'Featured · ' : '') + ({ Audition: 'New audition', Submission: 'New submission request', Gig: 'New gig', Job: 'New job' }[x.type] || 'New opportunity')));
    t.append(el('span', 'h', x.title));
    var line = [x.organization, x.pay || (x.badges.indexOf('Pay Not Provided') > -1 ? 'Pay not provided' : ''), (x.regions || []).join(' · ')].filter(Boolean).join(' · ');
    if (line) t.append(el('span', 's', line));
    b.append(t);
    b.addEventListener('click', function () { location.hash = 'posting-' + x.id.replace(/-/g, ''); });
    return b;
  }
  function feedItem(x) {
    if (x.kind === 'post') return postCard(x);
    if (x.kind === 'posting') return postingTile(x);
    if (x.kind === 'postings') {
      var st = el('div', 'cm-stack'), card = el('div', 'cm-card');
      var allAud = x.items.every(function (i) { return i.type === 'Audition'; });
      var h = el('div', 'cm-pad'); h.append(el('span', 'cm-tag', 'Opportunity Board'));
      var tt = el('p', ''); tt.style.cssText = 'font-weight:600;color:#fff;font-size:17px;margin-top:6px';
      tt.textContent = x.items.length + ' new ' + (allAud ? 'auditions' : 'opportunities') + (x.region === 'National' ? ' open to everyone' : ' in ' + (x.region === 'Remote' ? 'remote work' : 'the ' + x.region));
      h.append(tt); card.append(h);
      var l = el('div', 'cm-stack-list'); x.items.forEach(function (i) { l.append(postingTile(i, true)); }); card.append(l);
      st.append(card); return st;
    }
    if (x.kind === 'registry') {
      var r = el('button', 'cm-pc'); r.type = 'button';
      var ri = el('img'); ri.src = CROWN; ri.alt = ''; r.append(ri);
      var rt = el('div', 't'); rt.append(el('span', 'k', 'New in the Registry · ' + x.index), el('span', 'h', x.name));
      var s = [x.what, x.city].filter(Boolean).join(' · '); if (s) rt.append(el('span', 's', s));
      r.append(rt); r.addEventListener('click', function () { location.hash = 'res-' + x.indexId; });
      return r;
    }
    return el('div');
  }
  function views() {
    var o = [];
    if (S.myRegions.length) o.push(['mine', 'My regions first']);
    o.push(['all', 'All regions']);
    S.opts.regions.forEach(function (r) { o.push(['region:' + r, r]); });
    return o;
  }
  function buildFeed() {
    var root = $('cm-feed'); root.replaceChildren(); root.className = 'cm'; watermark(root);
    var bar = el('div', 'cm-bar');
    var chips = el('div', 'cm-chips'); chips.id = 'cm-chips'; chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Channels');
    var row = el('div', 'cm-row');
    var sel = el('select', 'cm-sel'); sel.id = 'cm-view'; sel.setAttribute('aria-label', 'Region');
    views().forEach(function (v) { var o = el('option', '', v[1]); o.value = v[0]; sel.append(o); });
    sel.value = S.feed.view; sel.addEventListener('change', function () { S.feed.view = sel.value; S.viewTouched = true; reloadFeed(); });
    row.append(sel);
    var cbell = el('span', ''); cbell.id = 'cm-chanbell'; row.append(cbell);
    if (!S.myRegions.length) row.append(btn('cm-link', 'Set your regions', function () { location.hash = 'profile'; }));
    var tools = el('div', 'cm-row cm-tools');
    tools.append(btn('cm-link', 'Search', searchSheet), btn('cm-link', 'Saved', savedSheet), btn('cm-link', 'Events', eventsSheet), btn('cm-link', 'Drafts', draftsSheet));
    if (S.me.isTeam) tools.append(btn('cm-link', 'Scheduled', scheduledSheet));
    bar.append(chips, row, tools);
    root.append(bar);
    var clip = el('div', 'cm-clip'); clip.id = 'cm-clip'; clip.hidden = true; root.append(clip);
    var comp = el('div', 'cm-card cm-pad'); comp.id = 'cm-composer'; root.append(comp); composerClosed();
    var list = el('div', ''); list.id = 'cm-list'; list.style.cssText = 'display:flex;flex-direction:column;gap:16px'; root.append(list);
    var more = el('div', ''); more.id = 'cm-more'; more.style.cssText = 'display:flex;justify-content:center;padding:8px 0 24px'; root.append(more);
    drawChips();
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { if (es[0].isIntersecting) loadMore(); }, { rootMargin: '600px' }).observe(more);
  }
  function drawChips() {
    var chips = $('cm-chips'); if (!chips) return;
    chips.replaceChildren();
    var joined = (S.profile && S.profile.mine && S.profile.mine.channels) || [];
    var list = [{ id: 'all', name: 'All' }].concat(S.channels.filter(function (c) { return c.kind === 'national' || joined.indexOf(c.id) > -1; }));
    list.forEach(function (c) {
      var b = btn('cm-chip', c.name, function () { S.feed.channel = c.id; drawChips(); channelBell(); reloadFeed(); });
      b.setAttribute('aria-pressed', S.feed.channel === c.id ? 'true' : 'false'); chips.append(b);
    });
    chips.append(btn('cm-chip add', '+ Cities', cityPicker));
    chips.append(btn('cm-chip add', 'Suggest a channel', suggest));
  }
  function cityPicker() {
    var s = sheet('City channels');
    s.box.append(el('p', 'cm-note', 'Follow the cities you live in or tour through. They show as channels in your Feed.'));
    var joined = ((S.profile.mine || {}).channels || []).slice();
    var box = el('div', 'cm-checks');
    S.channels.filter(function (c) { return c.kind === 'city'; }).forEach(function (c) {
      var l = el('label'), i = el('input'); i.type = 'checkbox'; i.checked = joined.indexOf(c.id) > -1;
      i.addEventListener('change', function () { var k = joined.indexOf(c.id); if (i.checked && k < 0) joined.push(c.id); if (!i.checked && k > -1) joined.splice(k, 1); });
      l.append(i, document.createTextNode(c.name + ' (' + c.region + ')')); box.append(l);
    });
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    s.box.append(box, btn('cm-btn', 'Save', function () {
      api('/api/community/profile', { channels: joined }).then(function (r) {
        if (!r.ok) { say(msg, r.data.error || 'That did not save.', false); return; }
        S.profile.mine = S.profile.mine || {}; S.profile.mine.channels = r.data.channels; drawChips(); s.close();
      });
    }), el('p', 'cm-note', 'Don’t see your city? Suggest it as a channel.'), msg);
  }
  function suggest() {
    var s = sheet('Suggest a channel');
    var t = el('textarea', 'cm-sel'); t.style.cssText = 'width:100%;min-height:90px'; t.maxLength = 300; t.placeholder = 'A city, or a topic like Voiceover or Stage management';
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    s.box.append(el('p', 'cm-note', 'The BTGM team adds channels. Tell us what you’d like to see.'), t, btn('cm-btn', 'Send', function () {
      api('/api/community/feed', { suggest: t.value }).then(function (r) { if (r.ok) { s.box.replaceChildren(btn('cm-x', '×', s.close, 'Close'), el('h2', '', 'Thank you'), el('p', 'cm-note', 'We’ll take a look.')); } else say(msg, r.data.error || 'That did not send.', false); });
    }), msg);
  }
  function composerClosed() {
    var comp = $('cm-composer'); comp.replaceChildren();
    if (S.muted) { comp.append(el('p', 'cm-note', 'Posting is paused on your account for now. You can still read everything. Questions? Email admin@blacktheatregirlmagic.com.')); return; }
    var row = el('div', 'cm-row'); row.style.flexWrap = 'nowrap';
    row.append(avatar({ id: S.me.id, name: S.me.name, photo: S.profile && S.profile.photo }));
    var b = btn('cm-compose-open', 'Share with the network...', function () { composer({}); });
    row.append(b); comp.append(row);
  }
  function composer(pre) {
    if (!S.guidelines) { guidelines(function () { composer(pre); }); return; }
    var comp = $('cm-composer'); comp.replaceChildren();
    var f = el('div', 'cm-compose');
    var ch = el('select', 'cm-sel'); ch.setAttribute('aria-label', 'Channel');
    var joined = (S.profile.mine || {}).channels || [];
    S.channels.filter(function (c) { return (!c.team_only || S.me.isTeam) && (c.kind === 'national' || joined.indexOf(c.id) > -1); }).forEach(function (c) {
      var o = el('option', '', c.name); o.value = c.id; ch.append(o);
    });
    // pre.scheduled: changing a post on the BTGM team's schedule. It fills the form the same way a draft does.
    var sched = pre.scheduled || null;
    var dr = pre.draft || sched, draftId = pre.draft ? pre.draft.id : null;
    var want = pre.channel || (dr && dr.channel_id) || '';
    ch.value = want && [].some.call(ch.options, function (o) { return o.value === want; }) ? want : (S.feed.channel !== 'all' && [].some.call(ch.options, function (o) { return o.value === S.feed.channel; }) ? S.feed.channel : 'booked-it');
    var t = el('textarea'); t.placeholder = 'Share a win, a question, a show or a link. Type @ to mention a member.'; t.maxLength = 3000; t.setAttribute('aria-label', 'Your post');
    mentionable(t);
    if (dr) t.btgmSeed(dr.body); else t.value = [pre.text, pre.link].filter(Boolean).join('\n');
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    var files = attachments(msg, dr ? dr.media : null);
    var bg = dr && dr.bg ? dr.bg : null, sw = el('div', 'cm-swatches'); sw.hidden = true;
    // Poll: 2 to 4 answers, open 1, 3 or 7 days. The post text is the question.
    var pollBox = el('div', 'cm-pollform'); pollBox.hidden = true;
    var pollIns = [], pollDays = el('select', 'cm-sel'); pollDays.setAttribute('aria-label', 'Poll stays open');
    [['1', 'Open 1 day'], ['3', 'Open 3 days'], ['7', 'Open 7 days']].forEach(function (o) { var op = el('option', '', o[1]); op.value = o[0]; pollDays.append(op); });
    pollDays.value = dr && dr.poll && dr.poll.days ? String(dr.poll.days) : '3';
    for (var pi = 0; pi < 4; pi++) { var pin = el('input', 'cm-sel'); pin.maxLength = 80; pin.placeholder = 'Answer ' + (pi + 1) + (pi > 1 ? ' (optional)' : ''); pin.setAttribute('aria-label', 'Poll answer ' + (pi + 1)); if (dr && dr.poll && dr.poll.options[pi]) pin.value = dr.poll.options[pi]; pollIns.push(pin); }
    pollBox.append(el('span', 'cm-note', 'Your post is the question. Votes are anonymous: members see only the totals.'));
    pollIns.forEach(function (x) { pollBox.append(x); });
    pollBox.append(pollDays, btn('cm-link', 'Remove poll', function () { pollBox.hidden = true; update(); }));
    if (dr && dr.poll) pollBox.hidden = false;
    function pollValue() { if (pollBox.hidden) return null; return { options: pollIns.map(function (x) { return x.value.trim(); }).filter(Boolean), days: +pollDays.value }; }
    sw.append(el('span', 'cm-note', 'Background'));
    ['none'].concat(BGS).forEach(function (k) {
      var b = btn('cm-sw ' + k, '', function () { bg = k === 'none' ? null : k; [].forEach.call(sw.querySelectorAll('.cm-sw'), function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); }, k === 'none' ? 'No background' : k + ' background');
      b.setAttribute('aria-pressed', (bg || 'none') === k ? 'true' : 'false'); sw.append(b);
    });
    var prev = el('div'), prevUrl = '';
    function update() {
      var short = t.value.trim().length > 0 && t.value.trim().length <= 130 && !/https?:\/\//i.test(t.value) && !files.list.length && pollBox.hidden;
      sw.hidden = !short;
      var m = t.value.match(/https?:\/\/[^\s<>"']+/i), u = m ? m[0].replace(/[),.;!?]+$/, '') : '';
      if (u !== prevUrl) {
        prevUrl = u; prev.replaceChildren();
        if (u) api('/api/community/link?url=' + encodeURIComponent(u)).then(function (r) { if (r.ok && prevUrl === u) { var lc = linkCard(r.data.preview); if (lc) { lc.style.margin = '0'; lc.style.pointerEvents = 'none'; prev.replaceChildren(lc); } } });
      }
    }
    t.addEventListener('input', update);
    var row = el('div', 'cm-row'); row.style.justifyContent = 'space-between';
    var left = el('div', 'cm-row');
    left.append(btn('cm-link', '+ Photos or video', function () { files.pick('image/*,video/*'); }), btn('cm-link', '+ Audio or PDF', function () { files.pick('audio/*,application/pdf'); }), btn('cm-link', 'Paste link', function () {
      if (!navigator.clipboard || !navigator.clipboard.readText) { t.focus(); say(msg, 'Long-press in the box and choose Paste.', true); return; }
      navigator.clipboard.readText().then(function (s) { if (s) { t.value = (t.value ? t.value + '\n' : '') + s.trim(); update(); } }).catch(function () { t.focus(); say(msg, 'Long-press in the box and choose Paste.', true); });
    }), btn('cm-link', '+ Poll', function () { pollBox.hidden = false; update(); pollIns[0].focus(); }));
    var right = el('div', 'cm-row');
    right.append(btn('cm-ghost', 'Cancel', composerClosed));
    // Schedule (BTGM team only): pick a day and time in Eastern time; the post goes up by itself.
    var when = el('input', 'cm-sel'); when.type = 'datetime-local'; when.setAttribute('aria-label', 'Day and time it goes up (Eastern time)');
    when.value = sched ? sched.when : nextWeekday10();
    var whenBox = el('div', 'cm-pollform'); whenBox.hidden = !sched;
    whenBox.append(el('span', 'cm-note', 'Goes up on (Eastern time)'), when, el('span', 'cm-note', 'It posts from your account within 5 minutes of this time, and members get the usual alerts. Find it under Scheduled above the Feed.'));
    if (!sched) whenBox.append(btn('cm-link', 'Post now instead', function () { whenBox.hidden = true; go.textContent = 'Post'; schedBtn.hidden = false; keep.hidden = false; }));
    var schedBtn = btn('cm-ghost', 'Schedule', function () { whenBox.hidden = false; go.textContent = 'Schedule post'; schedBtn.hidden = true; keep.hidden = true; when.focus(); });
    schedBtn.hidden = !S.me.isTeam || !!sched;
    function schedule() {
      var poll = pollValue();
      if (poll && poll.options.length < 2) { say(msg, 'A poll needs at least 2 answers.', false); return; }
      if (!when.value) { say(msg, 'Pick the day and time it should go up.', false); return; }
      go.disabled = true;
      api('/api/community/scheduled', { id: sched ? sched.id : null, channel: ch.value, body: t.btgmBody(), bg: sw.hidden ? null : bg, media: mediaOut(), poll: poll, when: when.value, draft: draftId }).then(function (r) {
        go.disabled = false;
        if (!r.ok) { say(msg, r.data.error || 'That didn’t schedule.', false); return; }
        composerClosed();
        var c = $('cm-composer'), note = el('p', 'cm-note', 'Scheduled for ' + etWhen(r.data.item.publish_at) + '. ');
        note.append(btn('cm-link', 'See what’s scheduled', scheduledSheet)); c.append(note);
      });
    }
    function mediaOut() { return files.list.map(function (m) { return { path: m.path, type: m.type, name: m.name, w: m.w, h: m.h }; }); }
    var keep = btn('cm-ghost', 'Save draft', function () {
      if (files.busy()) { say(msg, 'Wait for your photos to finish uploading.', false); return; }
      keep.disabled = true;
      api('/api/community/drafts', { id: draftId, channel: ch.value, body: t.btgmBody(), bg: sw.hidden ? null : bg, media: mediaOut(), poll: pollValue() }).then(function (r) {
        keep.disabled = false;
        if (!r.ok) { say(msg, r.data.error || 'Your draft didn’t save.', false); return; }
        draftId = r.data.item && r.data.item.id; say(msg, 'Draft saved. Find it under Drafts above the Feed.', true);
      });
    });
    keep.hidden = !!sched;
    right.append(keep, schedBtn);
    var go = btn('cm-btn', sched ? 'Save changes' : 'Post', function () {
      if (files.busy()) { say(msg, 'Wait for your photos to finish uploading.', false); return; }
      if (!whenBox.hidden) { schedule(); return; }
      var poll = pollValue();
      if (poll && poll.options.length < 2) { say(msg, 'A poll needs at least 2 answers.', false); return; }
      go.disabled = true;
      api('/api/community/feed', { channel: ch.value, body: t.btgmBody(), bg: sw.hidden ? null : bg, media: mediaOut(), poll: poll, draft: draftId }).then(function (r) {
        go.disabled = false;
        if (!r.ok) { say(msg, r.data.error || 'That did not post.', false); return; }
        composerClosed();
        var list = $('cm-list');
        list.insertBefore(postCard(r.data.item), list.firstChild);
        window.scrollTo({ top: $('cm-feed').offsetTop - 10, behavior: 'smooth' });
      });
    });
    right.append(go); row.append(left, right);
    f.append(ch, t, sw, pollBox, prev, files.node, whenBox, row, msg, el('p', 'cm-note', 'Video plays by link: paste a YouTube, Instagram or TikTok link.'));
    comp.append(f); update(); t.focus();
  }
  function reshare(p) {
    if (!S.guidelines) { guidelines(function () { reshare(p); }); return; }
    var s = sheet('Share to another channel');
    var ch = el('select', 'cm-sel'); var joined = (S.profile.mine || {}).channels || [];
    S.channels.filter(function (c) { return c.id !== p.channel && (!c.team_only || S.me.isTeam) && (c.kind === 'national' || joined.indexOf(c.id) > -1); }).forEach(function (c) { var o = el('option', '', c.name); o.value = c.id; ch.append(o); });
    var t = el('textarea', 'cm-sel'); t.style.cssText = 'width:100%;min-height:70px'; t.placeholder = 'Add a note (optional)'; t.maxLength = 3000;
    mentionable(t);
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    s.box.append(ch, t, btn('cm-btn', 'Share', function () {
      api('/api/community/feed', { channel: ch.value, body: t.btgmBody(), reshare_of: p.reshare && p.reshare.id ? p.reshare.id : p.id }).then(function (r) {
        if (!r.ok) { say(msg, r.data.error || 'That did not share.', false); return; }
        s.close(); var list = $('cm-list'); list.insertBefore(postCard(r.data.item), list.firstChild);
      });
    }), el('p', 'cm-note', 'Shares stay inside the BTGM member space.'), msg);
  }
  function reloadFeed() {
    S.feed.next = ''; S.feed.done = false; S.feed.phase = S.feed.view === 'mine' ? 'mine' : S.feed.view;
    var list = $('cm-list'); if (!list) return;
    list.replaceChildren(el('div', 'cm-skel'), el('div', 'cm-skel'));
    $('cm-more').replaceChildren();
    loadMore(true);
  }
  function loadMore(first) {
    var F = S.feed; if (F.busy || (F.done && !first)) return;
    F.busy = true;
    var scope = F.phase;
    var url = '/api/community/feed?channel=' + encodeURIComponent(F.channel) + '&scope=' + encodeURIComponent(scope) + (F.next ? '&before=' + encodeURIComponent(F.next) : '');
    api(url).then(function (r) {
      F.busy = false;
      var list = $('cm-list'); if (first) list.replaceChildren();
      if (!r.ok) { list.append(el('p', 'cm-note', r.data.error || 'The Feed did not load. Pull down to refresh.')); return; }
      if (r.data.channels) { S.channels = r.data.channels; }
      r.data.items.forEach(function (x) { list.append(feedItem(x)); });
      F.next = r.data.next;
      if (!F.next) {
        if (F.phase === 'mine' && S.myRegions.length) {
          F.phase = 'others'; F.next = '';
          var d = el('p', 'cm-divider', 'Elsewhere in the network'); list.append(d);
          setTimeout(function () { loadMore(); }, 0);
          return;
        }
        F.done = true;
        if (!list.children.length || (list.children.length === 1 && list.firstChild.className === 'cm-divider')) list.append(emptyNote());
        $('cm-more').replaceChildren(el('p', 'cm-note', list.children.length > 3 ? 'You’re all caught up.' : ''));
      } else $('cm-more').replaceChildren(btn('cm-ghost', 'Load more', function () { loadMore(); }));
    });
  }
  function emptyNote() {
    var c = el('div', 'cm-card cm-pad');
    c.append(el('p', '', S.feed.channel === 'all' ? 'Nothing here yet. Be the first: share a win in Booked It, or ask the network a question.' : 'No posts in ' + chanName(S.feed.channel) + ' yet. Start it off.'));
    return c;
  }
  // "Post the link you copied?" Only when the browser already allows reading the clipboard.
  function clipCheck() {
    var box = $('cm-clip'); if (!box || !navigator.permissions || !navigator.clipboard) return;
    navigator.permissions.query({ name: 'clipboard-read' }).then(function (p) {
      if (p.state !== 'granted') return;
      return navigator.clipboard.readText().then(function (s) {
        var m = String(s || '').match(/https?:\/\/[^\s<>"']+/i); if (!m) return;
        var key = 'btgmClipSeen'; try { if (sessionStorage.getItem(key) === m[0]) return; sessionStorage.setItem(key, m[0]); } catch (e) {}
        box.replaceChildren(el('span', '', 'Post the link you copied?'));
        var r = el('div', 'cm-row');
        r.append(btn('cm-btn', 'Post it', function () { box.hidden = true; composer({ link: m[0] }); }), btn('cm-link', 'No thanks', function () { box.hidden = true; }));
        box.append(r); box.hidden = false;
      });
    }).catch(function () {});
  }

  // ---- guidelines and first-run setup ----------------------------------------------------
  function guidelines(then) {
    var s = sheet('Community guidelines');
    s.box.append(el('p', 'cm-note', 'Before you post, please read and agree. These keep BTGM a safe, useful space for all of us.'));
    var ul = el('ul');
    ['This space is for Black and Brown women and femmes in the performing, technical and creative arts.',
      'Lift each other up. Disagree with care. No harassment, hate, put-downs or piling on.',
      'Share what you know. Answer questions when you can. Answers BTGM has checked are marked “Confirmed by BTGM.”',
      'Be yourself: your real name, and never pretend to be someone else.',
      'Only share what you have the right to share. Sides and breakdowns go in that audition’s thread, and they clear out after the audition.',
      'No selling, MLMs, or calls that charge you to audition. Promote your own show in Come See Me and your classes in Classes and Resources.',
      'If something feels off, report it. The member is never told who reported. The BTGM team can hide posts and pause accounts.'
    ].forEach(function (t) { ul.append(el('li', '', t)); });
    var full = el('p', 'cm-note'); var fa = el('a', '', 'Read the full community guidelines'); fa.href = '/help/guidelines'; fa.target = '_blank'; fa.rel = 'noopener'; full.append(fa);
    var pledge = el('label', 'cm-pledge'), box = el('input'), words = el('span');
    box.type = 'checkbox';
    words.append(el('b', '', 'What’s shared in BTGM stays in BTGM. '),
      document.createTextNode('I won’t screenshot, record or pass on members’ posts, comments, photos or files. I understand the Feed and threads carry my name, and that sharing them outside BTGM can mean removal from the network.'));
    pledge.append(box, words);
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    var agree = btn('cm-btn', 'I agree and take the pledge', function () {
      if (!box.checked) { say(msg, 'Please check the pledge box first.', false); return; }
      agree.disabled = true;
      api('/api/community/profile', { agree: true, pledge: true }).then(function (r) {
        if (!r.ok) { agree.disabled = false; say(msg, r.data.error || 'That did not save.', false); return; }
        S.guidelines = true; s.close();
        if (!S.myRegions.length) setup(then); else if (then) then();
      });
    });
    agree.disabled = true; box.addEventListener('change', function () { agree.disabled = !box.checked; msg.hidden = true; });
    s.box.append(ul, full, pledge, agree, msg);
  }
  function setup(then) {
    var s = sheet('Where are you based?');
    s.box.append(el('p', 'cm-note', 'Your Feed shows your regions first. Pick where you live and anywhere you tour or work often. You can change this in Profile.'));
    var home = el('select', 'cm-sel'); home.append(el('option', '', 'Home region'));
    home.firstChild.value = '';
    S.opts.regions.filter(function (r) { return ['National tour', 'Remote', 'Cruise and international'].indexOf(r) < 0; }).forEach(function (r) { var o = el('option', '', r); o.value = r; home.append(o); });
    var tour = el('div', 'cm-checks'), touring = [];
    S.opts.regions.forEach(function (r) { var l = el('label'), i = el('input'); i.type = 'checkbox'; i.value = r; i.addEventListener('change', function () { var k = touring.indexOf(r); if (i.checked && k < 0) touring.push(r); if (!i.checked && k > -1) touring.splice(k, 1); cities(); }); l.append(i, document.createTextNode(r)); tour.append(l); });
    var cityBox = el('div', 'cm-checks'), picked = [];
    function cities() {
      cityBox.replaceChildren();
      var regs = [home.value].concat(touring);
      S.channels.filter(function (c) { return c.kind === 'city' && regs.indexOf(c.region) > -1; }).forEach(function (c) {
        var l = el('label'), i = el('input'); i.type = 'checkbox'; i.checked = picked.indexOf(c.id) > -1 || c.region === home.value;
        if (i.checked && picked.indexOf(c.id) < 0) picked.push(c.id);
        i.addEventListener('change', function () { var k = picked.indexOf(c.id); if (i.checked && k < 0) picked.push(c.id); if (!i.checked && k > -1) picked.splice(k, 1); });
        l.append(i, document.createTextNode(c.name)); cityBox.append(l);
      });
      cityHead.hidden = !cityBox.children.length;
    }
    home.addEventListener('change', cities);
    var cityHead = el('p', '', 'City channels near you'); cityHead.style.fontWeight = '600'; cityHead.hidden = true;
    var types = (S.alerts && S.alerts.workTypes) || ['Theatre', 'Film', 'TV', 'Voice Over', 'Dance', 'Industrial', 'Commercial and Modeling', 'Music', 'Live Entertainment', 'Jobs'];
    var wantTypes = [], wt = el('div', 'cm-checks');
    types.forEach(function (t) { var l = el('label'), i = el('input'); i.type = 'checkbox'; i.addEventListener('change', function () { var k = wantTypes.indexOf(t); if (i.checked && k < 0) wantTypes.push(t); if (!i.checked && k > -1) wantTypes.splice(k, 1); }); l.append(i, document.createTextNode(t)); wt.append(l); });
    var preset = 'balanced', pnote = el('p', 'cm-note', PRESET_NOTE.balanced), pseg = el('div');
    function drawPreset() { pseg.replaceChildren(seg([['essentials', 'Essentials'], ['balanced', 'Balanced'], ['everything', 'Everything']], preset, function (v) { preset = v; pnote.textContent = PRESET_NOTE[v]; drawPreset(); }, 'Alerts preset')); }
    drawPreset();
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    var save = btn('cm-btn', 'Save and open the Feed', function () {
      if (!home.value) { say(msg, 'Pick your home region, or choose Skip.', false); return; }
      save.disabled = true;
      var p = draftProfile(); p.home_region = { v: home.value, vis: (p.home_region || {}).vis || 'all' }; p.tour_regions = { v: touring, vis: (p.tour_regions || {}).vis || 'all' };
      api('/api/community/profile', { profile: p }).then(function (r) {
        if (!r.ok) { save.disabled = false; say(msg, r.data.error || 'That did not save.', false); return; }
        var np = Object.assign({}, (S.alerts && S.alerts.prefs) || {}, ((S.alerts && S.alerts.presets) || PRESET_VALUES)[preset], { preset: preset, oppTypes: wantTypes, channels: {} });
        try { np.tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
        return api('/api/community/alerts', { prefs: np }).then(function (x) { if (x.ok && S.alerts) S.alerts.prefs = x.data.prefs; return api('/api/community/profile', { channels: picked }); }).then(function () { s.close(); refreshProfile().then(function () { buildFeed(); reloadFeed(); buildProfile(); if (then) then(); }); });
      });
    });
    var h1 = el('p', '', 'Kinds of work you want to hear about'); h1.style.fontWeight = '600';
    var h2 = el('p', '', 'How many alerts?'); h2.style.fontWeight = '600';
    s.box.append(home, el('p', '', 'Touring or working often in'), tour, cityHead, cityBox, h1, wt, h2, pseg, pnote, el('p', 'cm-note', 'You can fine-tune all of this in Profile, Notifications.'), save, btn('cm-link', 'Skip for now', function () { s.close(); if (then) then(); }), msg);
  }
  function draftProfile() {
    var m = (S.profile && S.profile.mine) || {}, out = {};
    Object.keys(m).forEach(function (k) { if (m[k] && typeof m[k] === 'object' && !Array.isArray(m[k])) out[k] = m[k]; });
    out.show_join_handle = !!m.show_join_handle; out.directory = !!m.directory; out.no_tags = !!m.no_tags; out.spotlight_ok = !!m.spotlight_ok;
    return out;
  }

  // ---- profiles ----------------------------------------------------------------------------
  function profileView(p) {
    var w = el('div', 'cm-pf');
    var top = el('div', 'cm-pf-top'); var av = el('div', 'cm-av');
    if (p.photo) { var i = el('img'); i.src = p.photo; i.alt = ''; av.append(i); } else av.textContent = initials(p.name);
    var t = el('div', 'cm-who'); var n = el('b', '', p.name); n.style.fontSize = '20px'; t.append(n);
    if (p.pronouns) t.append(el('span', 'cm-meta', p.pronouns));
    if (p.label) t.append(el('span', 'cm-tag', p.label));
    if (p.badges && p.badges.length) { var bw = el('div', 'cm-badges'); p.badges.forEach(function (b) { bw.append(badge(b)); }); t.append(bw); }
    top.append(av, t); w.append(top);
    var dl = el('dl');
    // Short link names, the way LinkedIn shows them: "YouTube", "Instagram @name", "example.com" (beta feedback, Dec 7)
    var SITES = { 'youtube.com': 'YouTube', 'youtu.be': 'YouTube', 'vimeo.com': 'Vimeo', 'instagram.com': 'Instagram', 'tiktok.com': 'TikTok', 'facebook.com': 'Facebook', 'threads.net': 'Threads',
      'x.com': 'X', 'twitter.com': 'X', 'linkedin.com': 'LinkedIn', 'linktr.ee': 'Linktree', 'drive.google.com': 'Google Drive', 'docs.google.com': 'Google Docs', 'dropbox.com': 'Dropbox',
      'backstage.com': 'Backstage', 'actorsaccess.com': 'Actors Access', 'castingnetworks.com': 'Casting Networks', 'imdb.com': 'IMDb', 'spotify.com': 'Spotify', 'open.spotify.com': 'Spotify', 'soundcloud.com': 'SoundCloud' };
    function linkName(href) {
      try {
        var u = new URL(href), host = u.hostname.replace(/^(www|m)\./, ''), name = SITES[host];
        var first = (u.pathname.split('/')[1] || '').replace(/^@/, '');
        if (name && /^(Instagram|TikTok|Threads|X|Linktree)$/.test(name) && /^[\w.]{2,30}$/.test(first) && !/^(p|reel|reels|share|status|video)$/i.test(first)) return name + ' @' + first;
        return name || host;
      } catch (e) { return href; }
    }
    function linkTo(href) { var a = el('a', '', linkName(href) + ' \u2197'); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = href; return a; }
    function row(k, v, isLink) {
      if (!v || (Array.isArray(v) && !v.length)) return;
      dl.append(el('dt', '', k));
      var dd = el('dd');
      if (isLink) dd.append(linkTo(v));
      else richText(dd, Array.isArray(v) ? v.join(', ') : v);
      dl.append(dd);
    }
    row('Home region', p.home_region); row('Tours and works in', p.tour_regions); row('Fields', p.fields); row('Unions', p.unions);
    row('Voice', p.voice); row('Dance', p.dance); row('Special skills', p.skills); row('Training', p.training);
    row('Open to', p.open_to); row('Resume or credits', p.resume, true); row('Website', p.website, true); row('Reel', p.reel, true);
    row('Socials', p.socials); row('Representation', p.representation);
    if (p.contact && ((p.contact.links || []).length || p.contact.note)) {
      dl.append(el('dt', '', 'Contact me'));
      var cd = el('dd');
      (p.contact.links || []).forEach(function (x) {
        var line = el('div'), href = /^https?:\/\//i.test(x) ? x : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(x) ? 'https://' + x : '';
        if (href) line.append(linkTo(href)); else line.textContent = x;
        cd.append(line);
      });
      if (p.contact.note) cd.append(el('div', 'cm-note', p.contact.note));
      dl.append(cd);
    } row('Instagram, Facebook or Threads', p.join_handle);
    if (dl.children.length) w.append(dl); else w.append(el('p', 'cm-note', 'She hasn’t shared more yet.'));
    return w;
  }
  function openProfile(id) {
    var s = sheet('');
    s.box.append(el('p', 'cm-note', 'Loading...'));
    api('/api/community/profile?id=' + encodeURIComponent(id)).then(function (r) {
      s.box.lastChild.remove();
      if (!r.ok) { s.box.append(el('p', 'cm-note', r.data.error || 'That profile did not load.')); return; }
      s.box.append(profileView(r.data.profile));
      if (id === S.me.id) s.box.append(btn('cm-ghost', 'Edit my profile', function () { s.close(); location.hash = 'profile'; }));
      else if (r.data.profile.label !== 'BTGM team') s.box.append(btn('cm-link', 'Mute or block', function () { s.close(); blockSheet({ id: id, name: r.data.profile.name, mode: r.data.blockMode || null }, function () { reloadFeed(); }); }));
      s.box.append(el('p', 'cm-note', 'Profiles are only seen by signed-in BTGM members, and each member chooses who sees each item.'));
    });
  }
  function visSelect(cur, label) {
    var s = el('select', 'cm-sel cm-vis'); s.setAttribute('aria-label', 'Who can see ' + label);
    S.opts.vis.forEach(function (v) { var o = el('option', '', 'Seen by: ' + VIS_LABEL[v].replace(/^O/, 'o').replace(/^M/, 'm').replace(/^A/, 'a')); o.value = v; s.append(o); }); s.value = cur; return s;
  }
  // ---- beta tester program (brief section 7a) -------------------------------------------------
  // The app checks every phase itself. Testers see a 1-2-3 bar here; the BTGM Team account sees nothing.
  function badge(name) {
    var b = el('span', 'cm-badge' + (/Pioneer/.test(name) ? ' gold' : ''));
    var i = el('img'); i.src = CROWN; i.alt = ''; b.append(i, document.createTextNode(name)); return b;
  }
  function isInstalled() {
    try { return navigator.standalone === true || ['standalone', 'fullscreen', 'minimal-ui'].some(function (m) { return window.matchMedia('(display-mode: ' + m + ')').matches; }); } catch (e) { return false; }
  }
  function reportInstalled() {
    if (!isInstalled() || !S.me) return;
    var key = 'btgmBetaInstalled:' + S.me.id;
    try { if (localStorage.getItem(key)) return; } catch (e) {}
    api('/api/member/beta', { installed: true }).then(function (r) {
      if (!r.ok) return;
      try { localStorage.setItem(key, '1'); } catch (e) {}
      if (!r.data.excluded) { S.beta = r.data; drawBeta(); }
    });
  }
  function loadBeta() {
    return api('/api/member/beta').then(function (r) { if (r.ok) { S.beta = r.data; drawBeta(); } });
  }
  function drawBeta() {
    var box = $('cm-beta'); if (!box) return;
    var b = S.beta; box.replaceChildren();
    if (!b || b.excluded || !b.phases) { box.hidden = true; return; }
    box.hidden = false;
    var doneN = b.phases.filter(function (p) { return p.done; }).length;
    var head = el('div', 'cm-row'); head.style.justifyContent = 'space-between';
    head.append(el('h2', 'mb-h2', 'Beta tester program'), el('span', 'cm-meta', b.closed ? 'Closed Dec 20 · ' + doneN + ' of 3 done' : doneN + ' of 3 done'));
    box.append(head);
    var bar = el('ol', 'cm-beta-bar'); bar.setAttribute('aria-label', 'Your beta progress: ' + doneN + ' of 3 phases done');
    b.phases.forEach(function (p, i) {
      var li = el('li', p.done ? 'done' : (i === 0 || b.phases[i - 1].done) ? 'now' : '');
      var dot = el('span', 'dot', p.done ? '✓' : String(p.n)); dot.setAttribute('aria-hidden', 'true');
      li.append(dot, el('span', 'lbl', p.title));
      bar.append(li);
    });
    box.append(bar);
    if (b.done) {
      var win = el('div', 'cm-beta-win');
      win.append(el('b', '', 'You finished the beta. Thank you!'));
      win.append(el('span', '', 'You’re entered in the BTGM merch drawing.' + (b.giftCard ? ' You’re one of the first ' + 10 + ' to finish, so a $10 gift card is coming your way. The BTGM team will be in touch.' : '')));
      box.append(win);
    }
    b.phases.forEach(function (p) {
      var d = el('details', 'cm-beta-ph' + (p.done ? ' done' : '')); if (!p.done && !b.phases.slice(0, p.n - 1).some(function (x) { return !x.done; })) d.open = true;
      var sm = el('summary'); sm.append(el('b', '', 'Phase ' + p.n + ': ' + p.title), el('span', 'cm-meta', p.done ? 'Done · ' + p.reward + ' unlocked' : 'Unlocks: ' + p.reward));
      d.append(sm);
      var ul = el('ul', 'cm-beta-steps');
      p.steps.forEach(function (st) { var li = el('li', st.done ? 'ok' : ''); li.append(el('span', 'tick', st.done ? '✓' : ''), el('span', '', st.label)); ul.append(li); });
      d.append(ul);
      if (p.n === 1 && !p.done && !b.closed) { var a = el('a', '', 'How to add BTGM to your home screen'); a.href = '/app'; d.append(a); }
      if (p.n === 3 && !p.steps[2].done && !b.closed) { var f = el('a', '', 'Open the beta feedback form'); f.href = '/beta-feedback'; d.append(f); }
      box.append(d);
    });
    if (b.closed && !b.done) { box.append(el('p', 'cm-note', 'The beta closed on December 20. Thank you for testing! The badges you earned stay on your profile.')); return; }
    var sl = el('label', 'cm-row'), sc = el('input'); sc.type = 'checkbox'; sc.checked = !!b.shoutout; sc.style.accentColor = '#ECBF31';
    sl.append(sc, document.createTextNode('Yes, thank me by name in the Feb 1 launch post when I finish'));
    var smsg = el('p', 'cm-msg'); smsg.hidden = true;
    sc.addEventListener('change', function () {
      sc.disabled = true;
      api('/api/member/beta', { shoutout: sc.checked }).then(function (r) { sc.disabled = false; if (r.ok) { S.beta.shoutout = sc.checked; say(smsg, sc.checked ? 'Saved. We’ll thank you by name.' : 'Saved. No shout-out.', true); } else { sc.checked = !sc.checked; say(smsg, r.data.error || 'That did not save.', false); } });
    });
    box.append(sl, smsg, el('p', 'cm-note', b.closed ? 'The beta closed on December 20. Your badges show on your profile and stay there.' : 'The app checks each step on its own as you go. Badges show on your profile and stay there.'));
  }

  function buildProfile() {
    var root = $('cm-profile'); if (!root) return; root.replaceChildren(); root.className = 'cm';
    var betaBox = el('div', 'cm-card cm-pad cm-form cm-beta'); betaBox.id = 'cm-beta'; betaBox.hidden = true; root.append(betaBox);
    if (S.beta) drawBeta();
    var mine = (S.profile && S.profile.mine) || {};
    var form = el('div', 'cm-card cm-pad cm-form');
    var h = el('h2', 'mb-h2', 'Your profile'); form.append(h);
    form.append(el('p', 'cm-note', 'Profiles are never public. Choose who sees each item. Links and socials start as only you and the BTGM team. There are no phone, address or email fields: members reach you through the links you choose to show.'));
    var get = {};
    function field(key, label, input, def) {
      var f = el('div', 'cm-field'); f.append(el('span', '', label)); f.append(input);
      var vs = visSelect((mine[key] && mine[key].vis) || def, label); f.append(vs);
      form.append(f); return vs;
    }
    function text(key, label, def, ph, long, type) {
      var i = el(long ? 'textarea' : 'input'); if (!long) i.type = type || 'text'; i.value = (mine[key] && mine[key].v) || ''; if (ph) i.placeholder = ph;
      var vs = field(key, label, i, def);
      get[key] = function () { return { v: i.value, vis: vs.value }; };
    }
    function checks(key, label, options, def) {
      var box = el('div', 'cm-checks'), cur = (mine[key] && mine[key].v) || [];
      options.forEach(function (o) { var l = el('label'), i = el('input'); i.type = 'checkbox'; i.value = o; i.checked = cur.indexOf(o) > -1; l.append(i, document.createTextNode(o)); box.append(l); });
      var vs = field(key, label, box, def);
      get[key] = function () { return { v: [].filter.call(box.querySelectorAll('input'), function (x) { return x.checked; }).map(function (x) { return x.value; }), vis: vs.value }; };
    }
    // Photo
    var pf = el('div', 'cm-field'); pf.append(el('span', '', 'Photo'));
    var prow = el('div', 'cm-row'); var pav = el('div', 'cm-av'); pav.style.cssText = 'width:72px;height:72px;cursor:default';
    var photoPath = (mine.photo && mine.photo.v) || '';
    function drawAv(src) { pav.replaceChildren(); if (src) { var i = el('img'); i.src = src; i.alt = ''; pav.append(i); } else pav.textContent = initials(S.me.name); }
    drawAv(S.profile.photo);
    var pmsg = el('p', 'cm-msg'); pmsg.hidden = true;
    prow.append(pav, btn('cm-ghost', 'Choose a photo', function () {
      var inp = el('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.addEventListener('change', function () { if (!inp.files[0]) return; say(pmsg, 'Uploading...', true); upload(inp.files[0], true).then(function (m) { photoPath = m.path; drawAv(m.preview); pmsg.hidden = true; }).catch(function (e) { say(pmsg, e.message, false); }); });
      inp.click();
    }), btn('cm-link', 'Remove', function () { photoPath = ''; drawAv(''); }));
    var pvs = visSelect((mine.photo && mine.photo.vis) || 'all', 'Photo');
    pf.append(prow, pvs, pmsg); form.append(pf);
    get.photo = function () { return { v: photoPath, vis: pvs.value }; };
    text('pronouns', 'Pronouns', 'all', 'she/her');
    // Regions
    var hr = el('select'); hr.append(el('option', '', 'Choose your home region')); hr.firstChild.value = '';
    S.opts.regions.forEach(function (r) { var o = el('option', '', r); o.value = r; hr.append(o); }); hr.value = (mine.home_region && mine.home_region.v) || '';
    var hvs = field('home_region', 'Home region', hr, 'all'); get.home_region = function () { return { v: hr.value, vis: hvs.value }; };
    checks('tour_regions', 'Regions you tour or work in often', S.opts.regions, 'all');
    checks('fields', 'Fields of work', S.opts.fields, 'all');
    checks('unions', 'Union affiliations', S.opts.unions, 'all');
    text('voice', 'Voice type and range', 'all', 'Mezzo, belt to E5');
    text('dance', 'Dance styles', 'all', 'Jazz, tap, West African');
    text('skills', 'Special skills', 'all', 'Aerial, stage combat, piano');
    text('training', 'Training', 'all', 'Schools, programs, teachers', true);
    text('resume', 'Resume or credits link', 'team', 'https://', false, 'url');
    text('website', 'Website', 'team', 'https://', false, 'url');
    text('reel', 'Reel', 'team', 'https://', false, 'url');
    text('socials', 'Socials', 'team', '@yourhandle on Instagram');
    text('representation', 'Representation', 'team', 'Agency or manager');
    // Contact me (brief section 14): handles or links and a short note. Never email, phone or address.
    var cf = el('div', 'cm-field'), cur = (mine.contact && mine.contact.v) || {}, cl = (cur.links || []).slice(), cins = [];
    cf.append(el('span', '', 'Contact me'), el('span', 'cm-note', 'How you’d like members to reach you: handles or links (Instagram, Threads, Facebook, website or booking link). No phone, email or address.'));
    for (var ck = 0; ck < 5; ck++) {
      var ci = el('input'); ci.type = 'text'; ci.maxLength = 120; ci.value = cl[ck] || '';
      ci.placeholder = ck === 0 ? '@yourhandle on Instagram, or a link' : 'Another handle or link'; ci.setAttribute('aria-label', 'Contact handle or link ' + (ck + 1));
      if (ck >= Math.max(2, cl.length + 1)) ci.hidden = true;
      cins.push(ci); cf.append(ci);
    }
    var cmore = btn('cm-link', '+ Add another', function () {
      var h = cins.filter(function (x) { return x.hidden; })[0]; if (h) { h.hidden = false; h.focus(); }
      cmore.hidden = !cins.some(function (x) { return x.hidden; });
    });
    cmore.hidden = !cins.some(function (x) { return x.hidden; });
    var cn = el('input'); cn.type = 'text'; cn.maxLength = 160; cn.value = cur.note || ''; cn.placeholder = 'Optional note, like “DM me on IG about tour housing”'; cn.setAttribute('aria-label', 'Contact note');
    var cvs = visSelect((mine.contact && mine.contact.vis) || 'team', 'Contact me');
    cf.append(cmore, cn, cvs); form.append(cf);
    get.contact = function () { return { v: { links: cins.map(function (x) { return x.value.trim(); }).filter(Boolean), note: cn.value.trim() }, vis: cvs.value }; };
    checks('open_to', 'Open to', S.opts.openTo, 'all');
    // Join handle and directory
    var jf = el('div', 'cm-field');
    var jl = el('label', 'cm-row'), jc = el('input'); jc.type = 'checkbox'; jc.checked = !!mine.show_join_handle; jc.style.accentColor = '#ECBF31';
    jl.append(jc, document.createTextNode('Show the handle I gave when I joined' + (S.socialHandle ? ' (' + S.socialHandle + ')' : '')));
    var jvs = visSelect((mine.join_handle && mine.join_handle.vis) || 'team', 'your join handle');
    jf.append(el('span', '', 'Your join handle'), jl, jvs, el('span', 'cm-note', 'BTGM used it to confirm who you are. It stays with the team unless you turn this on.'));
    form.append(jf);
    var df = el('div', 'cm-field'); var dl2 = el('label', 'cm-row'), dc = el('input'); dc.type = 'checkbox'; dc.checked = !!mine.directory; dc.style.accentColor = '#ECBF31';
    dl2.append(dc, document.createTextNode('List me in the member directory')); df.append(el('span', '', 'Member directory'), dl2, el('span', 'cm-note', 'Off unless you turn it on. Members can always open your profile by tapping your name on a post.'));
    form.append(df);
    var tf = el('div', 'cm-field'), tl = el('label', 'cm-row'), tc = el('input'); tc.type = 'checkbox'; tc.checked = !mine.no_tags; tc.style.accentColor = '#ECBF31';
    tl.append(tc, document.createTextNode('Let members @mention me'));
    tf.append(el('span', '', '@mentions'), tl, el('span', 'cm-note', 'When this is off, members can’t tag you in posts or comments, and you get no mention alerts.'));
    form.append(tf);
    var sf = el('div', 'cm-field'), sl = el('label', 'cm-row'), sc = el('input'); sc.type = 'checkbox'; sc.checked = !!mine.spotlight_ok; sc.style.accentColor = '#ECBF31';
    sl.append(sc, document.createTextNode('The BTGM team may feature me in a member spotlight'));
    sf.append(el('span', '', 'Member spotlight'), sl, el('span', 'cm-note', 'Off unless you turn it on. You approve the exact words first, and it’s posted only in Announcements.'));
    form.append(sf);
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    var save = btn('cm-btn', 'Save my profile', function () {
      var p = {}; Object.keys(get).forEach(function (k) { p[k] = get[k](); });
      p.join_handle = { vis: jvs.value }; p.show_join_handle = jc.checked; p.directory = dc.checked; p.no_tags = !tc.checked; p.spotlight_ok = sc.checked;
      var cv = p.contact.v, bad = cv.links.concat([cv.note]).some(function (x) { return /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(x) || /^mailto:|^tel:/i.test(x) || /\+?\d[\d\s().-]{6,}\d/.test(x); });
      if (bad) { say(msg, 'Contact me can’t include an email address or phone number. Use a handle or link instead.', false); return; }
      save.disabled = true;
      api('/api/community/profile', { profile: p }).then(function (r) {
        save.disabled = false;
        if (!r.ok) { say(msg, r.data.error || 'That did not save.', false); return; }
        say(msg, 'Saved.', true);
        loadBeta();
        var oldRegions = S.myRegions.join('|');
        refreshProfile().then(function () { if (S.myRegions.join('|') !== oldRegions) { buildFeed(); reloadFeed(); } });
      });
    });
    form.append(save, msg, btn('cm-link', 'See my profile as members see it', function () { openProfile(S.me.id); }));
    root.append(form);

    var al = el('div', 'cm-card cm-pad cm-form'); al.id = 'cm-notify'; root.append(al); buildNotify();
    var tx = el('div', 'cm-card cm-pad cm-form'); tx.id = 'cm-texts'; tx.hidden = true; root.append(tx); if (window.BTGMTexts) window.BTGMTexts.settings(tx);
    buildSafety(root);

    // Directory
    var dir = el('div', 'cm-card cm-pad cm-form');
    dir.append(el('h2', 'mb-h2', 'Member directory'));
    var q = el('input', 'cm-sel'); q.type = 'search'; q.placeholder = 'Search by name, region or field'; q.style.width = '100%';
    var dlist = el('div', 'cm-dir'), loaded = null;
    function drawDir() {
      dlist.replaceChildren();
      var s = q.value.trim().toLowerCase();
      var rows = (loaded || []).filter(function (m) { return !s || [m.name, m.home_region].concat(m.fields).join(' ').toLowerCase().indexOf(s) > -1; });
      if (!rows.length) dlist.append(el('p', 'cm-note', loaded && loaded.length ? 'No one matches.' : 'No members have joined the directory yet.'));
      rows.slice(0, 200).forEach(function (m) {
        var b = btn('', '', function () { openProfile(m.id); });
        var av = el('div', 'cm-av sm'); if (m.photo) { var i = el('img'); i.src = m.photo; i.alt = ''; av.append(i); } else av.textContent = initials(m.name);
        var t = el('div', 'cm-who'); t.append(el('b', '', m.name), el('span', 'cm-meta', [m.home_region].concat(m.fields.slice(0, 3)).filter(Boolean).join(' · ')));
        b.append(av, t); dlist.append(b);
      });
    }
    q.addEventListener('input', drawDir);
    var open = btn('cm-ghost', 'Browse the directory', function () {
      open.remove(); dlist.append(el('p', 'cm-note', 'Loading...'));
      api('/api/community/profile?directory=1').then(function (r) { loaded = r.ok ? r.data.items : []; dir.insertBefore(q, dlist); drawDir(); });
    });
    dir.append(el('p', 'cm-note', 'Only members who turned on the directory are listed.'), open, dlist);
    root.append(dir);
    root.append(btn('cm-link', 'Read the community guidelines', function () { guidelines(); }));
  }
  function refreshProfile() {
    return api('/api/community/profile').then(function (r) {
      if (!r.ok) return;
      S.profile = r.data.profile; S.channels = r.data.channels; S.myRegions = r.data.myRegions; S.opts = r.data.options;
      S.guidelines = r.data.guidelines; S.muted = r.data.muted; S.socialHandle = r.data.socialHandle;
      if (S.feed.view === 'mine' && !S.myRegions.length) S.feed.view = 'all';
      if (S.myRegions.length && S.feed.view === 'all' && !S.viewTouched) S.feed.view = 'mine';
    });
  }

  // ---- alerts --------------------------------------------------------------------------------
  function b64ToBytes(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function pushOn(msg) {
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent), standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (ios && !standalone) { say(msg, 'On iPhone, alerts work once BTGM is on your Home Screen. Open blacktheatregirlmagic.com/app in Safari to add it, then turn alerts on from the app.', false); return; }
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { say(msg, 'This browser can’t show alerts. You’ll still see what’s new in the bell at the top.', false); return; }
    if (!S.alerts || !S.alerts.pushKey) { say(msg, 'Phone alerts aren’t switched on yet. New activity still shows in the bell at the top.', false); return; }
    Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') { say(msg, 'Alerts are blocked for this site. Allow notifications for blacktheatregirlmagic.com in your phone’s settings, then try again.', false); return; }
      return navigator.serviceWorker.register('/sw.js').then(function () { return navigator.serviceWorker.ready; }).then(function (reg) {
        return reg.pushManager.getSubscription().then(function (sub) { return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(S.alerts.pushKey) }); });
      }).then(function (sub) { return api('/api/community/alerts', { subscribe: sub.toJSON() }); }).then(function (r) {
        if (r.ok) say(msg, 'Alerts are on for this phone.', true); else say(msg, r.data.error || 'Alerts did not turn on.', false);
      });
    }).catch(function () { say(msg, 'Alerts did not turn on. Please try again.', false); });
  }
  function loadAlerts() {
    return api('/api/community/alerts').then(function (r) {
      if (!r.ok) return; S.alerts = r.data;
      pauseBanner(); channelBell();
      var b = $('cm-bell'); if (!b) return;
      var n = b.querySelector('b'); if (r.data.unread) { n.textContent = r.data.unread > 9 ? '9+' : r.data.unread; n.hidden = false; } else n.hidden = true;
    });
  }
  function openAlerts() {
    var s = sheet('Alerts'), list = el('div', 'cm-alerts');
    var items = (S.alerts && S.alerts.items) || [];
    if (!items.length) list.append(el('p', 'cm-note', 'Nothing yet. Replies to your posts and comments, and new comments in threads you follow, show up here.'));
    items.forEach(function (a) {
      var l = el('a', a.read_at ? '' : 'new', a.text); l.href = a.url || '#feed';
      l.append(el('small', '', ago(a.created_at)));
      l.addEventListener('click', function () { s.close(); });
      list.append(l);
    });
    s.box.append(list);
    if (items.some(function (a) { return !a.read_at; })) api('/api/community/alerts', { read: true }).then(function () { S.alerts.items.forEach(function (a) { a.read_at = a.read_at || new Date().toISOString(); }); var n = $('cm-bell').querySelector('b'); n.hidden = true; });
  }


  // ---- notification settings (approved Dec 6, 2026) ----------------------------------------------
  var PRESET_LABEL = { essentials: 'Essentials', balanced: 'Balanced', everything: 'Everything', custom: 'Custom' };
  var PRESET_VALUES = { essentials: { opps: 'off', bigCalls: false, rsvp: false, reactions: false, registry: false, paidOnly: true }, balanced: { opps: 'daily', bigCalls: true, rsvp: true, reactions: false, registry: false, paidOnly: true }, everything: { opps: 'now', bigCalls: true, rsvp: true, reactions: true, registry: true, paidOnly: false } };
  var PRESET_NOTE = {
    essentials: 'Replies to you, threads you follow, Announcements and account notices. New postings show in the Feed but don’t alert you.',
    balanced: 'Essentials, plus one alert a day with new paid opportunities in your regions, Big Auditions (Broadway, tours and large shows) as they land, and reminders for auditions you RSVP’d to.',
    everything: 'All new opportunities in your regions as they land, Big Auditions (Broadway, tours and large shows) everywhere, every channel you’ve joined, New in the Registry, and reactions.',
    custom: 'Your own mix. Pick a preset any time to start over.'
  };
  function hourLabel(h) { return h === 0 ? 'Midnight' : h === 12 ? 'Noon' : (h % 12) + (h < 12 ? ' AM' : ' PM'); }
  function hourSelect(v, label) { var s2 = el('select', 'cm-sel'); s2.setAttribute('aria-label', label); for (var h = 0; h < 24; h++) { var o = el('option', '', hourLabel(h)); o.value = h; s2.append(o); } s2.value = v; return s2; }
  function toggle(label, on, fn, note) {
    var l = el('label', 'cm-row'); l.style.cssText = 'justify-content:space-between;flex-wrap:nowrap;gap:12px';
    var t = el('span', '', label); if (note) { t.append(el('br')); t.append(el('span', 'cm-note', note)); }
    var i = el('input'); i.type = 'checkbox'; i.checked = !!on; i.style.cssText = 'accent-color:#ECBF31;width:22px;height:22px;flex:none';
    i.addEventListener('change', function () { fn(i.checked); });
    l.append(t, i); return l;
  }
  function seg(options, value, fn, label) {
    var w = el('div', 'cm-chips'); w.setAttribute('role', 'group'); if (label) w.setAttribute('aria-label', label);
    options.forEach(function (o) { var b = btn('cm-chip', o[1], function () { fn(o[0]); }); b.setAttribute('aria-pressed', value === o[0] ? 'true' : 'false'); w.append(b); });
    return w;
  }
  function savePrefs(p, msg) {
    return api('/api/community/alerts', { prefs: p }).then(function (r) {
      if (!r.ok) { if (msg) say(msg, r.data.error || 'That did not save.', false); return; }
      S.alerts.prefs = r.data.prefs; if (msg) say(msg, 'Saved.', true); pauseBanner();
    });
  }
  function buildNotify() {
    var box = $('cm-notify'); if (!box) return;
    if (!S.alerts || !S.alerts.prefs) { loadAlerts().then(function () { if (S.alerts && S.alerts.prefs) buildNotify(); }); return; }
    var P = JSON.parse(JSON.stringify(S.alerts.prefs)), msg = el('p', 'cm-msg'); msg.hidden = true;
    function custom() { var was = P.preset; P.preset = 'custom'; if (was !== 'custom') { var y = window.scrollY; redraw(); window.scrollTo(0, y); } }
    function redraw() { box.replaceChildren(); draw(); }
    function draw() {
      box.append(el('h2', 'mb-h2', 'Notifications'));
      box.append(el('p', 'cm-note', 'Choose what reaches your phone so BTGM stays useful without flooding you. These settings also decide what shows in the bell.'));
      var pmsg = el('p', 'cm-msg'); pmsg.hidden = true;
      box.append(btn('cm-btn', 'Turn on alerts on this phone', function () { pushOn(pmsg); }), pmsg);
      // Presets
      var pr = el('div', 'cm-field'); pr.append(el('span', '', 'Preset'));
      pr.append(seg([['essentials', 'Essentials'], ['balanced', 'Balanced'], ['everything', 'Everything']].concat(P.preset === 'custom' ? [['custom', 'Custom']] : []), P.preset, function (v) {
        if (v === 'custom') return;
        var keep = { quiet: P.quiet, bundleHour: P.bundleHour, tz: P.tz, pausedUntil: P.pausedUntil, team: P.team, oppScope: P.oppScope, oppTypes: P.oppTypes, oppUnion: P.oppUnion };
        P = Object.assign({}, P, S.alerts.presets[v], keep, { preset: v, channels: {}, replies: true, threads: true, oppUpdates: true });
        redraw();
      }, 'Preset'));
      pr.append(el('span', 'cm-note', PRESET_NOTE[P.preset])); box.append(pr);
      // Conversations
      box.append(el('h3', 'mb-h2', 'Conversations'));
      box.append(toggle('Replies and @mentions', P.replies, function (v) { P.replies = v; custom(); }));
      box.append(toggle('Threads you follow', P.threads, function (v) { P.threads = v; custom(); }, 'You follow a thread when you comment, tap Interested or RSVP, or tap its bell. Mute any one thread from its bell.'));
      box.append(toggle('Reactions to your posts', P.reactions, function (v) { P.reactions = v; custom(); }));
      // Opportunities
      box.append(el('h3', 'mb-h2', 'Opportunities'));
      var of = el('div', 'cm-field'); of.append(el('span', '', 'New postings'));
      of.append(seg([['off', 'Off'], ['daily', 'Once a day'], ['now', 'As they land']], P.opps, function (v) { P.opps = v; custom(); redraw(); }, 'New postings'));
      box.append(of);
      if (P.opps !== 'off') {
        var sc = el('div', 'cm-field'); sc.append(el('span', '', 'Where'));
        sc.append(seg([['mine', 'My regions'], ['all', 'All regions']], P.oppScope, function (v) { P.oppScope = v; custom(); redraw(); }, 'Where'));
        if (!S.myRegions.length && P.oppScope === 'mine') sc.append(el('span', 'cm-note', 'Set your regions above, or you’ll hear about every region.'));
        box.append(sc);
        var wt = el('div', 'cm-field'); wt.append(el('span', '', 'Kinds of work (none picked means all)'));
        var cb = el('div', 'cm-checks');
        S.alerts.workTypes.forEach(function (t) { var l = el('label'), i = el('input'); i.type = 'checkbox'; i.checked = P.oppTypes.indexOf(t) > -1; i.addEventListener('change', function () { var k = P.oppTypes.indexOf(t); if (i.checked && k < 0) P.oppTypes.push(t); if (!i.checked && k > -1) P.oppTypes.splice(k, 1); custom(); }); l.append(i, document.createTextNode(t)); cb.append(l); });
        wt.append(cb); box.append(wt);
        var un = el('div', 'cm-field'); un.append(el('span', '', 'Union status'));
        un.append(seg([['both', 'Both'], ['union', 'Union'], ['nonunion', 'Non-union']], P.oppUnion, function (v) { P.oppUnion = v; custom(); redraw(); }, 'Union status'));
        box.append(un);
        box.append(toggle('Paid work only', P.paidOnly, function (v) { P.paidOnly = v; custom(); }));
        if (P.opps === 'daily') { var bt = el('div', 'cm-field'); bt.append(el('span', '', 'Daily alert time')); var bs = hourSelect(P.bundleHour, 'Daily alert time'); bs.addEventListener('change', function () { P.bundleHour = +bs.value; }); bt.append(bs); box.append(bt); }
      }
      box.append(toggle('Big Auditions', P.bigCalls, function (v) { P.bigCalls = v; custom(); }, 'Paid Broadway, national tour and other large-scale auditions in any region, as soon as they’re on the board. Follows your kinds of work and union choices.'));
      box.append(toggle('Updates on postings you follow', P.oppUpdates, function (v) { P.oppUpdates = v; custom(); }, 'Pay confirmed, Confirmed by BTGM answers, corrections, and when a company doesn’t give pay.'));
      box.append(toggle('RSVP reminders', P.rsvp, function (v) { P.rsvp = v; custom(); }, 'The day before an audition you said you’re going to.'));
      box.append(toggle('Deadline reminders', P.deadlines !== false, function (v) { P.deadlines = v; }, 'The day before a posting you tapped Interested on closes.'));
      // Channels
      box.append(el('h3', 'mb-h2', 'Channels'));
      var joined = (S.profile.mine || {}).channels || [];
      S.channels.filter(function (c) { return c.kind === 'national' || joined.indexOf(c.id) > -1; }).forEach(function (c) {
        var f = el('div', 'cm-field'); f.append(el('span', '', c.name));
        f.append(seg([['all', 'All posts'], ['pinned', 'Pinned and BTGM'], ['off', 'Off']], channelMode(c), function (v) { P.channels[c.id] = v; custom(); redraw(); }, c.name));
        box.append(f);
      });
      box.append(toggle('New in the Registry', P.registry, function (v) { P.registry = v; custom(); }));
      // Timing
      box.append(el('h3', 'mb-h2', 'Timing'));
      box.append(toggle('Quiet hours', P.quiet.on, function (v) { P.quiet.on = v; redraw(); }, 'Alerts wait and arrive together when quiet hours end.'));
      if (P.quiet.on) {
        var qr = el('div', 'cm-row'); var qs = hourSelect(P.quiet.start, 'Quiet hours start'), qe = hourSelect(P.quiet.end, 'Quiet hours end');
        qs.addEventListener('change', function () { P.quiet.start = +qs.value; }); qe.addEventListener('change', function () { P.quiet.end = +qe.value; });
        qr.append(document.createTextNode('From'), qs, document.createTextNode('to'), qe); box.append(qr);
      }
      var pz = el('div', 'cm-field'); pz.append(el('span', '', 'Pause all alerts'));
      var paused = P.pausedUntil && Date.parse(P.pausedUntil) > Date.now();
      if (paused) pz.append(el('span', 'cm-note', 'Paused until ' + new Date(P.pausedUntil).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '.'));
      var prow = el('div', 'cm-row');
      [['1h', '1 hour'], ['tomorrow', 'Until tomorrow'], ['1w', '1 week']].forEach(function (o) { prow.append(btn('cm-ghost', o[1], function () { pauseFor(o[0]).then(function () { P.pausedUntil = S.alerts.prefs.pausedUntil; redraw(); }); })); });
      if (paused) prow.append(btn('cm-link', 'Resume', function () { pauseFor('off').then(function () { P.pausedUntil = null; redraw(); }); }));
      pz.append(prow, el('span', 'cm-note', 'For tech week, travel or a break.')); box.append(pz);
      // Team
      if (S.me.isTeam) {
        box.append(el('h3', 'mb-h2', 'Team alerts'));
        var tm = el('div', 'cm-field'); tm.append(el('span', '', 'Review queue, reports and corrections'));
        tm.append(seg([['now', 'As they land'], ['daily', 'Once a day']], P.team.mode, function (v) { P.team.mode = v; redraw(); }, 'Team alerts'));
        box.append(tm, toggle('Hold team alerts during my quiet hours', P.team.quiet, function (v) { P.team.quiet = v; }), el('p', 'cm-note', 'New join requests still email admin@.'));
      }
      box.append(el('p', 'cm-note', 'Always on: account notices like an invite being used or a note from the BTGM team about your own post. They’re rare. Nobody gets more than ' + S.alerts.pushesPerHour + ' phone alerts an hour; extras wait for the next one.'));
      box.append(btn('cm-btn', 'Save notification settings', function () { savePrefs(P, msg); }), msg);
    }
    function channelMode(c) {
      if (P.channels[c.id]) return P.channels[c.id];
      if (c.id === 'announcements') return 'all';
      if (P.preset === 'everything') return 'all';
      if (c.kind === 'city' && c.region === ((S.profile.mine || {}).home_region || {}).v) return 'pinned';
      return 'off';
    }
    draw();
  }
  function pauseFor(choice) {
    return api('/api/community/alerts', { pause: choice }).then(function (r) { if (r.ok) { S.alerts.prefs.pausedUntil = r.data.pausedUntil; pauseBanner(); } });
  }
  function pauseBanner() {
    var host = $('cm-feed'); if (!host) return;
    var b = $('cm-paused'); if (b) b.remove();
    var p = S.alerts && S.alerts.prefs; if (!p || !p.pausedUntil || Date.parse(p.pausedUntil) <= Date.now()) return;
    b = el('div', 'cm-clip'); b.id = 'cm-paused';
    b.append(el('span', '', 'Alerts paused until ' + new Date(p.pausedUntil).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })), btn('cm-link', 'Resume', function () { pauseFor('off'); }));
    var bar = host.querySelector('.cm-bar'); if (bar) bar.after(b); else host.prepend(b);
  }
  // The bell on a post or posting: follow, mute, or back to automatic
  function followBell(kind, id) {
    var b = btn('cm-link', '🔔 …'), mode = '';
    function lbl() { b.textContent = mode === 'mute' ? '🔕 Muted' : (mode === 'follow' || mode === 'auto') ? '🔔 Following' : '🔔 Follow'; b.setAttribute('aria-label', mode === 'mute' ? 'Alerts muted for this thread. Tap to change.' : 'Alerts for this thread. Tap to change.'); }
    b.auto = function () { if (!mode) { mode = 'auto'; lbl(); } };
    api('/api/community/alerts?follow=' + kind + '&id=' + encodeURIComponent(id)).then(function (r) { if (r.ok) { mode = r.data.mode; lbl(); } });
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      var wrap = b.parentNode; wrap.style.position = 'relative';
      menu(wrap, [
        ['Follow: alert me about new comments', function () { set('follow'); }],
        ['Mute: no alerts from this thread', function () { set('mute'); }],
        ['Automatic (follow when I comment, tap Interested or RSVP)', function () { set(''); }]
      ]);
    });
    function set(m) { api('/api/community/alerts', { follow: { kind: kind, id: id, mode: m } }).then(function (r) { if (r.ok) { mode = r.data.mode; lbl(); } }); }
    lbl(); return b;
  }
  function channelBell() {
    var host = $('cm-chanbell'); if (!host) return; host.replaceChildren();
    if (S.feed.channel === 'all' || !S.alerts || !S.alerts.prefs) return;
    var c = S.channels.find(function (x) { return x.id === S.feed.channel; }); if (!c) return;
    var P = S.alerts.prefs, cur = P.channels[c.id] || (c.id === 'announcements' || P.preset === 'everything' ? 'all' : (c.kind === 'city' && c.region === ((S.profile.mine || {}).home_region || {}).v ? 'pinned' : 'off'));
    var names = { all: 'All posts', pinned: 'Pinned and BTGM', off: 'Off' };
    var b = btn('cm-link', '🔔 ' + names[cur], function (e) {
      e.stopPropagation(); host.style.position = 'relative';
      menu(host, ['all', 'pinned', 'off'].map(function (m) { return [names[m] + (m === cur ? ' ✓' : ''), function () {
        var p = JSON.parse(JSON.stringify(P)); p.channels[c.id] = m; p.preset = 'custom';
        savePrefs(p).then(function () { channelBell(); var nb = $('cm-notify'); if (nb) { nb.replaceChildren(); buildNotify(); } });
      }]; }));
    }, 'Alerts for ' + c.name);
    host.append(b);
  }

  // ---- team: reports and channels -----------------------------------------------------------------
  function buildMod() {
    var root = $('cm-mod'); if (!root || !S.me.isTeam) return;
    root.hidden = false; root.replaceChildren();
    root.append(el('h2', 'mb-h2', 'Community reports'));
    var body = el('div', ''); body.style.cssText = 'display:flex;flex-direction:column;gap:12px;width:100%';
    root.append(body);
    api('/api/community/mod').then(function (r) {
      if (!r.ok) { body.append(el('p', 'ob-note', r.data.error || 'Reports did not load.')); return; }
      if (!r.data.reports.length) body.append(el('p', 'ob-note', 'No open reports.'));
      r.data.reports.forEach(function (x) {
        var c = el('div', 'mb-row');
        c.append(el('b', '', (x.file ? 'File in a ' : '') + x.kind + ' by ' + (x.target ? x.target.author : 'someone') + (x.target && x.target.hidden ? ' (hidden)' : '')));
        if (x.target && x.target.body) c.append(el('span', 'mb-quote', plainText(x.target.body).slice(0, 400)));
        if (x.asReported != null) { c.append(el('span', 'ob-note', x.target ? 'Edited since it was reported. As reported:' : 'Removed since it was reported. As reported:'), el('span', 'mb-quote', x.asReported.slice(0, 400))); }
        c.append(el('span', 'ob-note', 'Reported by ' + x.by + ', ' + ago(x.at) + (x.reason ? ': ' + x.reason : '')));
        var a = el('div', 'mb-actions');
        if (x.target) {
          var go = el('a', 'mb-ghost', 'See it'); go.href = '#' + x.target.where; a.append(go);
          a.append(btn('mb-ghost', x.target.hidden ? 'Unhide' : 'Hide', function () { mod(x.target.hidden ? 'unhide' : 'hide', x.kind, x.target.id, buildMod); }));
          a.append(btn('mb-ghost', 'Pause the author', function () { muteSheet({ id: x.target.authorId, name: x.target.author }); }));
          if (window.BTGMTeam) a.append(btn('mb-ghost', 'Her history', function () { window.BTGMTeam.open(x.target.authorId); }));
        }
        a.append(btn('ob-btn', 'Done', function () { api('/api/community/mod', { action: 'resolve', report: x.id }).then(buildMod); }));
        // Where it stands, who has it, and the next step (team only; the reporter sees only Received or Being reviewed)
        var st = el('div', 'cm-row cm-rstate');
        var stSel = el('select', 'cm-sel'); stSel.setAttribute('aria-label', 'Report status');
        [['new', 'New'], ['reviewing', 'Being reviewed']].forEach(function (o) { var op = el('option', '', o[1]); op.value = o[0]; stSel.append(op); }); stSel.value = x.status === 'reviewing' ? 'reviewing' : 'new';
        var who = el('select', 'cm-sel'); who.setAttribute('aria-label', 'Who has it'); who.append(el('option', '', 'Nobody yet')); who.firstChild.value = '';
        (r.data.team || []).forEach(function (t) { var op = el('option', '', t.name); op.value = t.id; who.append(op); }); who.value = x.reviewer ? x.reviewer.id : '';
        var nx = el('input', 'cm-sel'); nx.placeholder = 'Next step (team only)'; nx.maxLength = 300; nx.value = x.next_step || '';
        var sm = el('p', 'cm-msg'); sm.hidden = true;
        st.append(stSel, who, nx, btn('mb-ghost', 'Save', function () {
          api('/api/community/mod', { action: 'report', report: x.id, status: stSel.value, reviewer: who.value || null, next_step: nx.value }).then(function (res) { say(sm, res.ok ? 'Saved.' : (res.data.error || 'That didn’t save.'), res.ok); });
        }));
        c.append(st, sm, a); body.append(c);
      });
      if (r.data.muted.length) {
        body.append(el('h3', 'mb-h2', 'Paused members'));
        r.data.muted.forEach(function (m) {
          var row = el('div', 'mb-row');
          row.append(el('b', '', m.name), el('span', 'ob-note', 'Until ' + new Date(m.muted_until).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })));
          row.append(btn('mb-ghost', 'Lift the pause', function () { api('/api/community/mod', { action: 'unmute', member: m.id }).then(buildMod); }));
          body.append(row);
        });
      }
      // Add a channel
      var add = el('details', ''); add.append(el('summary', '', 'Add a channel'));
      var f = el('div', 'cm-form'); f.style.padding = '12px 0';
      var nm = el('input', 'cm-sel'); nm.placeholder = 'Name, like Atlanta or Voiceover';
      var kind = el('select', 'cm-sel'); [['national', 'Topic channel (national)'], ['city', 'City channel']].forEach(function (o) { var op = el('option', '', o[1]); op.value = o[0]; kind.append(op); });
      var reg = el('select', 'cm-sel'); S.opts.regions.forEach(function (rg) { var op = el('option', '', rg); op.value = rg; reg.append(op); }); reg.hidden = true;
      kind.addEventListener('change', function () { reg.hidden = kind.value !== 'city'; });
      var blurb = el('input', 'cm-sel'); blurb.placeholder = 'One line about it (optional)';
      var m2 = el('p', 'cm-msg'); m2.hidden = true;
      f.append(nm, kind, reg, blurb, btn('ob-btn', 'Add channel', function () {
        api('/api/community/mod', { action: 'channel', name: nm.value, kind: kind.value, region: reg.value, blurb: blurb.value }).then(function (x) {
          if (x.ok) { say(m2, 'Added.', true); S.channels.push(x.data.channel); drawChips(); } else say(m2, x.data.error || 'That did not save.', false);
        });
      }), m2);
      add.append(f); body.append(add);
      buildTeamExtras(body);
    });
  }

  // ---- member extras (Dec 8): save, mute/block, search, polls, drafts, events, spotlight, report status ----
  var EV_KIND = { show: 'Show', workshop: 'Workshop', meetup: 'Meetup', other: 'Event' };
  function when(t) { return new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function thanks(s, title, note) { s.box.replaceChildren(btn('cm-x', '×', s.close, 'Close'), el('h2', '', title), el('p', 'cm-note', note)); }
  function list0() { var d = el('div', ''); d.style.cssText = 'display:flex;flex-direction:column;gap:12px'; return d; }

  function toggleSave(p, c) {
    api('/api/community/saved', { kind: 'post', ref: p.id, on: !p.saved }).then(function (r) {
      if (!r.ok) { alert(r.data.error || 'That did not save.'); return; }
      p.saved = r.data.saved; if (c && c.parentNode) c.replaceWith(postCard(p));
    });
  }
  function saveResource(ref, b) {
    var on = b.getAttribute('aria-pressed') !== 'true';
    api('/api/community/saved', { kind: 'resource', ref: ref, on: on }).then(function (r) {
      if (!r.ok) { alert(r.data.error || 'That did not save.'); return; }
      b.setAttribute('aria-pressed', r.data.saved ? 'true' : 'false'); b.textContent = r.data.saved ? 'Saved' : 'Save';
    });
  }

  // Mute or block another member. Private: nobody is told. The BTGM team can't be muted or blocked.
  function blockSheet(m, done) {
    var s = sheet(m.name);
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    function set(mode) {
      api('/api/community/blocks', { member: m.id, mode: mode }).then(function (r) {
        if (!r.ok) { say(msg, r.data.error || 'That did not save.', false); return; }
        s.close(); if (done) done(r.data.mode);
      });
    }
    if (m.mode) {
      s.box.append(el('p', 'cm-note', m.mode === 'block' ? 'You blocked ' + m.name + '.' : 'You muted ' + m.name + '.'),
        btn('cm-btn', m.mode === 'block' ? 'Unblock' : 'Unmute', function () { set('none'); }));
      if (m.mode === 'mute') s.box.append(btn('cm-ghost', 'Block instead', function () { set('block'); }));
    } else {
      s.box.append(el('p', 'cm-note', 'Only you see this, and ' + m.name + ' isn’t told.'));
      s.box.append(el('b', '', 'Mute'), el('p', 'cm-note', 'You stop seeing her posts and comments and get no alerts from her. She can still see yours.'), btn('cm-btn', 'Mute ' + m.name.split(' ')[0], function () { set('mute'); }));
      s.box.append(el('b', '', 'Block'), el('p', 'cm-note', 'Neither of you sees the other’s posts, comments or profile, and neither can tag the other or comment on the other’s posts. She isn’t told, but she may notice.'), btn('cm-ghost', 'Block ' + m.name.split(' ')[0], function () { set('block'); }));
      s.box.append(el('p', 'cm-note', 'If someone is harassing you, please also report the post or comment so the BTGM team can step in.'));
    }
    s.box.append(msg);
  }

  // A poll on a post: anonymous, counts show once she has voted (or it closed, or it's hers).
  function pollBlock(p, c) {
    var P = p.poll, box = el('div', 'cm-poll'), showing = P.total !== null && P.total !== undefined;
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Poll');
    P.options.forEach(function (o, i) {
      var b = btn('cm-poll-opt', '', function () { vote(P.mine === i ? null : i); });
      b.disabled = !!P.closed || !!S.muted;
      if (P.mine === i) b.setAttribute('aria-pressed', 'true');
      if (showing) { var pct = P.total ? Math.round(o.count * 100 / P.total) : 0; var bar = el('i', 'cm-poll-bar'); bar.style.width = pct + '%'; b.append(bar); }
      b.append(el('span', '', o.text));
      if (showing) b.append(el('b', '', (P.total ? Math.round(o.count * 100 / P.total) : 0) + '%'));
      box.append(b);
    });
    var bits = [showing ? P.total + (P.total === 1 ? ' vote' : ' votes') : 'Vote to see results', P.closed ? 'Closed' : (P.closes_at ? 'Closes ' + when(P.closes_at) : ''), 'Anonymous'];
    if (P.mine !== null && P.mine !== undefined && !P.closed) bits.push('Tap your answer again to take it back');
    box.append(el('span', 'cm-meta', bits.filter(Boolean).join(' · ')));
    function vote(choice) {
      api('/api/community/poll', { post: p.id, choice: choice }).then(function (r) {
        if (!r.ok) { alert(r.data.error || 'Your vote did not save.'); return; }
        if (c && c.parentNode) c.replaceWith(postCard(r.data.item));
      });
    }
    return box;
  }

  function searchSheet() {
    var s = sheet('Search the Feed');
    var q = el('input', 'cm-sel'); q.type = 'search'; q.placeholder = 'Words in a post'; q.style.width = '100%'; q.setAttribute('aria-label', 'Search the Feed');
    var out = list0(); out.style.marginTop = '12px';
    var t = null;
    function run() {
      var v = q.value.trim();
      if (v.length < 2) { out.replaceChildren(); return; }
      out.replaceChildren(el('p', 'cm-note', 'Searching...'));
      api('/api/community/feed?search=' + encodeURIComponent(v)).then(function (r) {
        if (q.value.trim() !== v) return;
        out.replaceChildren();
        if (!r.ok) { out.append(el('p', 'cm-note', r.data.error || 'Search didn’t work. Please try again.')); return; }
        if (!r.data.items.length) { out.append(el('p', 'cm-note', 'No posts match.')); return; }
        r.data.items.forEach(function (p) { out.append(postCard(p)); });
      });
    }
    q.addEventListener('input', function () { clearTimeout(t); t = setTimeout(run, 350); });
    s.box.append(q, el('p', 'cm-note', 'Searches the posts you can see, newest first.'), out); q.focus();
  }

  function savedSheet() {
    var s = sheet('Saved');
    var out = list0(); s.box.append(el('p', 'cm-note', 'Only you see what you save.'), out);
    out.append(el('p', 'cm-note', 'Loading...'));
    api('/api/community/saved').then(function (r) {
      out.replaceChildren();
      if (!r.ok) { out.append(el('p', 'cm-note', r.data.error || 'Your saved items didn’t load.')); return; }
      if (!r.data.items.length) { out.append(el('p', 'cm-note', 'Nothing saved yet. Tap ⋯ on a post and choose Save for later, or tap Save on a resource.')); return; }
      r.data.items.forEach(function (x) {
        if (x.kind === 'post' && x.post) { out.append(postCard(x.post)); return; }
        var row = el('div', 'mb-row');
        if (x.gone) row.append(el('span', 'cm-note', x.kind === 'post' ? 'A post you saved is no longer available.' : 'A resource you saved is no longer listed.'));
        else row.append(btn('cm-link', x.title, function () { s.close(); location.hash = 'res-' + x.ref; }), el('span', 'cm-note', x.blurb || ''));
        row.append(btn('cm-link', 'Remove', function () { api('/api/community/saved', { kind: x.kind, ref: x.ref, on: false }).then(function () { row.remove(); }); }));
        out.append(row);
      });
    });
  }

  // ---- drafts ----
  function draftsSheet() {
    var s = sheet('Your drafts');
    var out = list0(); s.box.append(out);
    out.append(el('p', 'cm-note', 'Loading...'));
    api('/api/community/drafts').then(function (r) {
      out.replaceChildren();
      if (!r.ok) { out.append(el('p', 'cm-note', r.data.error || 'Your drafts didn’t load.')); return; }
      if (!r.data.items.length) { out.append(el('p', 'cm-note', 'No drafts. Tap Save draft while you write a post to finish it later.')); return; }
      out.append(el('p', 'cm-note', 'Only you see your drafts. A draft you don’t touch for ' + r.data.keepDays + ' days is deleted.'));
      r.data.items.forEach(function (d) {
        var row = el('div', 'mb-row');
        var words = plainText(d.body).trim();
        row.append(el('b', '', words ? (words.length > 90 ? words.slice(0, 87) + '...' : words) : (d.media.length ? d.media.length + ' photo or file' + (d.media.length === 1 ? '' : 's') : 'Poll draft')));
        row.append(el('span', 'cm-meta', [chanName(d.channel_id), 'Saved ' + ago(d.updated_at), d.poll ? 'Has a poll' : ''].filter(Boolean).join(' · ')));
        var a = el('div', 'mb-actions');
        a.append(btn('ob-btn', 'Open', function () { s.close(); location.hash = 'feed'; composer({ draft: d }); }));
        a.append(btn('mb-ghost', 'Delete', function () { if (confirm('Delete this draft?')) api('/api/community/drafts', { delete: d.id }).then(function () { row.remove(); }); }));
        row.append(a); out.append(row);
      });
    });
  }

  // ---- scheduled posts (BTGM team only) ----
  var ET = 'America/New_York';
  function etWhen(t) { return new Date(t).toLocaleString('en-US', { timeZone: ET, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'; }
  // The next weekday at 10 AM Eastern, as the form wants it ("2026-12-18T10:00")
  function nextWeekday10() {
    var d = new Date(new Date().toLocaleDateString('en-CA', { timeZone: ET }) + 'T12:00:00Z');
    do { d.setUTCDate(d.getUTCDate() + 1); } while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
    return d.toISOString().slice(0, 10) + 'T10:00';
  }
  function scheduledSheet() {
    var s = sheet('Scheduled posts');
    var out = list0(); s.box.append(el('p', 'cm-note', 'Only the BTGM team sees this. Each post goes up by itself at its time (Eastern), from the account that scheduled it.'), out);
    function draw() {
      out.replaceChildren(el('p', 'cm-note', 'Loading...'));
      api('/api/community/scheduled').then(function (r) {
        out.replaceChildren();
        if (!r.ok) { out.append(el('p', 'cm-note', r.data.error || 'The schedule didn’t load.')); return; }
        var open = r.data.items.filter(function (x) { return x.status !== 'posted'; });
        var done = r.data.items.filter(function (x) { return x.status === 'posted'; }).reverse();
        if (!open.length) out.append(el('p', 'cm-note', 'Nothing waiting. Write a post and tap Schedule to add one.'));
        open.forEach(function (x) { out.append(rowFor(x)); });
        if (done.length) { out.append(el('h3', '', 'Posted in the last 14 days')); done.forEach(function (x) { out.append(rowFor(x)); }); }
      });
    }
    function rowFor(x) {
      var row = el('div', 'mb-row');
      var top = el('div', 'cm-row');
      top.append(el('span', 'cm-tag' + (x.status === 'failed' ? ' red' : ''), x.status === 'failed' ? 'Didn’t post' : x.status === 'posted' ? 'Posted' : x.status === 'posting' ? 'Going up now' : 'Waiting'));
      row.append(top);
      var words = plainText(x.body).trim();
      row.append(el('b', '', words ? (words.length > 120 ? words.slice(0, 117) + '...' : words) : (x.media.length ? x.media.length + ' photo or file' + (x.media.length === 1 ? '' : 's') : 'Post')));
      row.append(el('span', 'cm-meta', [etWhen(x.status === 'posted' && x.posted_at ? x.posted_at : x.publish_at), chanName(x.channel_id), x.author ? 'From ' + x.author : '', x.changed_by ? 'Changed by ' + x.changed_by : '', x.poll ? 'Has a poll' : '', x.media.length ? x.media.length + ' attached' : ''].filter(Boolean).join(' · ')));
      if (x.error) row.append(el('span', 'cm-note', x.error));
      var a = el('div', 'mb-actions');
      if (x.status === 'scheduled' || x.status === 'failed') {
        a.append(btn('ob-btn', 'Edit', function () { s.close(); location.hash = 'feed'; composer({ scheduled: x }); window.scrollTo({ top: $('cm-feed').offsetTop - 10, behavior: 'smooth' }); }));
        a.append(btn('mb-ghost', 'Post now', function () {
          if (!confirm('Put this post on the Feed now? Members get the usual alerts.')) return;
          api('/api/community/scheduled', { post_now: x.id }).then(function (r) { if (!r.ok) { row.append(el('span', 'cm-msg', r.data.error || 'That didn’t post.')); return; } draw(); reloadFeed(); });
        }));
        a.append(btn('mb-ghost', 'Delete', function () {
          if (!confirm('Take this post off the schedule and delete it?')) return;
          api('/api/community/scheduled', { delete: x.id }).then(function (r) { if (!r.ok) { row.append(el('span', 'cm-msg', r.data.error || 'That didn’t delete.')); return; } draw(); });
        }));
      }
      if (x.status === 'posted' && x.post_id) a.append(btn('mb-ghost', 'See the post', function () { s.close(); location.hash = 'post-' + x.post_id; }));
      row.append(a);
      return row;
    }
    draw();
  }

  // ---- events calendar ----
  function eventRow(e, onChange) {
    var row = el('div', 'mb-row cm-event');
    var top = el('div', 'cm-row'); top.append(el('span', 'cm-tag', EV_KIND[e.kind] || 'Event'));
    if (e.status === 'pending') top.append(el('span', 'cm-tag', 'Waiting for the team'));
    if (e.status === 'declined') top.append(el('span', 'cm-tag red', 'Not added'));
    row.append(top, el('b', '', e.title));
    row.append(el('span', 'cm-meta', [when(e.starts_at) + (e.ends_at ? ' to ' + when(e.ends_at) : ''), e.place, e.region].filter(Boolean).join(' · ')));
    if (e.details) row.append(el('span', '', e.details));
    if (e.review_note && e.status === 'declined') row.append(el('span', 'cm-note', 'Note from the team: ' + e.review_note));
    var a = el('div', 'mb-actions');
    if (e.link) { var l = el('a', 'mb-ghost', 'Details and tickets'); l.href = e.link; l.target = '_blank'; l.rel = 'noopener noreferrer'; a.append(l); }
    if (e.by && e.by.id) a.append(btn('cm-link', 'Added by ' + (e.by.team ? 'BTGM' : e.by.name), function () { if (!e.by.team) openProfile(e.by.id); }));
    if (e.mine || S.me.isTeam) a.append(btn('cm-link', 'Remove', function () { if (confirm('Remove this event?')) api('/api/community/events', { delete: e.id }).then(function () { row.remove(); if (onChange) onChange(); }); }));
    row.append(a);
    return row;
  }
  function eventForm(back) {
    var f = el('div', 'cm-form');
    var title = el('input', 'cm-sel'); title.placeholder = 'What is it? (a show, workshop or meetup)'; title.maxLength = 120;
    var kind = el('select', 'cm-sel'); kind.setAttribute('aria-label', 'Kind of event');
    Object.keys(EV_KIND).forEach(function (k) { var o = el('option', '', EV_KIND[k]); o.value = k; kind.append(o); });
    var start = el('input', 'cm-sel'); start.type = 'datetime-local'; start.setAttribute('aria-label', 'Starts');
    var end = el('input', 'cm-sel'); end.type = 'datetime-local'; end.setAttribute('aria-label', 'Ends (optional)');
    var place = el('input', 'cm-sel'); place.placeholder = 'Venue and city'; place.maxLength = 160;
    var region = el('select', 'cm-sel'); region.setAttribute('aria-label', 'Region'); region.append(el('option', '', 'Region (optional)')); region.firstChild.value = '';
    S.opts.regions.forEach(function (r) { var o = el('option', '', r); o.value = r; region.append(o); });
    var link = el('input', 'cm-sel'); link.type = 'url'; link.placeholder = 'Ticket or info link (https://, optional)';
    var details = el('textarea', 'cm-sel'); details.placeholder = 'Anything else members should know (optional)'; details.maxLength = 1000; details.style.minHeight = '70px';
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    var lab = function (t, n) { var w = el('label', 'cm-field'); w.append(el('span', '', t), n); return w; };
    var go = btn('cm-btn', S.me.isTeam ? 'Add to the calendar' : 'Send to the team', function () {
      if (!start.value) { say(msg, 'Add the date and start time.', false); return; }
      go.disabled = true;
      api('/api/community/events', { title: title.value, kind: kind.value, starts_at: new Date(start.value).toISOString(), ends_at: end.value ? new Date(end.value).toISOString() : null, place: place.value, region: region.value, link: link.value, details: details.value }).then(function (r) {
        go.disabled = false;
        if (!r.ok) { say(msg, r.data.error || 'That didn’t send.', false); return; }
        back(r.data.pending ? 'Thanks! The BTGM team will look at it before it shows on the calendar.' : 'Added.');
      });
    });
    f.append(title, lab('Kind', kind), lab('Starts', start), lab('Ends (optional)', end), place, region, link, details, go, msg);
    if (!S.me.isTeam) f.append(el('p', 'cm-note', 'The BTGM team checks each event before it shows. Nobody gets an alert when it’s added.'));
    return f;
  }
  function eventsSheet() {
    var s = sheet('Events');
    var body = el('div', ''); s.box.append(body);
    function draw(note) {
      body.replaceChildren(el('p', 'cm-note', 'Loading...'));
      api('/api/community/events').then(function (r) {
        body.replaceChildren();
        if (note) body.append(el('p', 'cm-note', note));
        if (!r.ok) { body.append(el('p', 'cm-note', r.data.error || 'The calendar didn’t load.')); return; }
        if (!S.muted) body.append(btn('cm-btn', S.me.isTeam ? 'Add an event' : 'Suggest an event', function () { body.replaceChildren(btn('cm-link', '‹ Back to events', function () { draw(); }), eventForm(draw)); }));
        if (r.data.mine.length) { body.append(el('h3', 'mb-h2', 'Your suggestions')); var m = list0(); r.data.mine.forEach(function (e) { m.append(eventRow(e)); }); body.append(m); }
        body.append(el('h3', 'mb-h2', 'Coming up'));
        if (!r.data.items.length) { body.append(el('p', 'cm-note', 'Nothing on the calendar yet. Suggest a show, workshop or meetup.')); return; }
        var l = list0(), day = '';
        r.data.items.forEach(function (e) {
          var d = new Date(e.starts_at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
          if (d !== day) { day = d; l.append(el('p', 'cm-divider', d)); }
          l.append(eventRow(e));
        });
        body.append(l);
      });
    }
    draw();
  }

  // ---- member spotlight: her review ----
  function spotlightSheet(id) {
    var s = sheet('Your spotlight');
    s.box.append(el('p', 'cm-note', 'Loading...'));
    api('/api/community/spotlight').then(function (r) {
      var x = r.ok && (r.data.items || []).filter(function (i) { return i.id === id; })[0];
      s.box.replaceChildren(btn('cm-x', '×', s.close, 'Close'), el('h2', '', 'Your spotlight'));
      if (!x) { s.box.append(el('p', 'cm-note', r.ok ? 'This spotlight isn’t available anymore.' : (r.data.error || 'It didn’t load.'))); return; }
      if (x.status !== 'sent') {
        var said = { approved: 'You approved it. The team will post it in Announcements.', changes: 'You asked for changes. The team will send you a new version.', declined: 'You said no, so it won’t be posted.', published: 'It’s posted in Announcements.' }[x.status] || '';
        s.box.append(el('p', 'cm-note', said), richText(el('div', 'cm-body mb-quote'), x.preview));
        return;
      }
      s.box.append(el('p', 'cm-note', 'The BTGM team wrote this about you. If you approve, it’s posted exactly like this in Announcements, with your name tagged. Nothing goes up without your yes.'));
      s.box.append(richText(el('div', 'cm-body mb-quote'), x.preview));
      var note = el('textarea', 'cm-sel'); note.placeholder = 'What would you like changed?'; note.maxLength = 600; note.style.cssText = 'width:100%;min-height:80px'; note.hidden = true;
      var msg = el('p', 'cm-msg'); msg.hidden = true;
      function answer(a) {
        api('/api/community/spotlight', { respond: x.id, answer: a, note: note.value }).then(function (res) {
          if (!res.ok) { say(msg, res.data.error || 'That didn’t send.', false); return; }
          thanks(s, 'Thank you', { approve: 'The team will post it in Announcements.', changes: 'The team will send you a new version to look at.', decline: 'No problem. It won’t be posted.' }[a]);
        });
      }
      var a = el('div', 'mb-actions');
      a.append(btn('cm-btn', 'Approve it', function () { answer('approve'); }));
      var ch = btn('cm-ghost', 'Ask for changes', function () { if (note.hidden) { note.hidden = false; ch.textContent = 'Send my changes'; note.focus(); } else answer('changes'); });
      a.append(ch, btn('cm-link', 'No thanks', function () { if (confirm('Say no to this spotlight?')) answer('decline'); }));
      s.box.append(note, a, msg);
    });
  }

  // ---- Profile tab: privacy and safety, your reports, your spotlights ----
  function buildSafety(root) {
    var card = el('div', 'cm-card cm-pad cm-form'); card.id = 'cm-safety';
    card.append(el('h2', 'mb-h2', 'Muted and blocked'));
    var bl = el('div', ''); card.append(bl);
    function drawBlocks() {
      bl.replaceChildren(el('p', 'cm-note', 'Loading...'));
      api('/api/community/blocks').then(function (r) {
        bl.replaceChildren();
        if (!r.ok) { bl.append(el('p', 'cm-note', r.data.error || 'Your list didn’t load.')); return; }
        if (!r.data.items.length) { bl.append(el('p', 'cm-note', 'You haven’t muted or blocked anyone. To do it, tap ⋯ on one of her posts or open her profile.')); return; }
        r.data.items.forEach(function (m) {
          var row = el('div', 'mb-row');
          row.append(el('b', '', m.name), el('span', 'cm-meta', m.mode === 'block' ? 'Blocked' : 'Muted'));
          row.append(btn('cm-link', m.mode === 'block' ? 'Unblock' : 'Unmute', function () { api('/api/community/blocks', { member: m.id, mode: 'none' }).then(function () { drawBlocks(); reloadFeed(); }); }));
          bl.append(row);
        });
      });
    }
    drawBlocks();
    card.append(el('h2', 'mb-h2', 'Your reports'));
    var rl = el('div', ''); card.append(rl);
    api('/api/community/report').then(function (r) {
      if (!r.ok) { rl.append(el('p', 'cm-note', r.data.error || 'Your reports didn’t load.')); return; }
      if (!r.data.items.length) { rl.append(el('p', 'cm-note', 'No reports in the last 90 days.')); return; }
      rl.append(el('p', 'cm-note', 'Where each report stands. For privacy, we don’t share what the team did about it.'));
      r.data.items.forEach(function (x) {
        var row = el('div', 'mb-row');
        row.append(el('b', '', (x.file ? 'A file in a ' : 'A ') + x.kind + ', ' + ago(x.at)));
        if (x.what) row.append(el('span', 'mb-quote', x.what));
        row.append(el('span', 'cm-tag' + (x.stage === 'Closed' ? ' ok' : ''), x.stage));
        rl.append(row);
      });
    });
    var sp = el('div', ''); card.append(sp);
    api('/api/community/spotlight').then(function (r) {
      if (!r.ok || !r.data.items || !r.data.items.length) return;
      sp.append(el('h2', 'mb-h2', 'Your spotlights'));
      r.data.items.forEach(function (x) {
        var row = el('div', 'mb-row');
        var lbl = { sent: 'Waiting for your answer', approved: 'You approved it', changes: 'You asked for changes', declined: 'You said no', published: 'Posted' }[x.status] || x.status;
        row.append(el('b', '', lbl), el('span', 'cm-meta', ago(x.sent_at || x.created_at)), btn('cm-link', x.status === 'sent' ? 'Review it' : 'See it', function () { spotlightSheet(x.id); }));
        sp.append(row);
      });
    });
    root.append(card);
  }

  // ---- Team tab extras: broken links, events to review, spotlights ----
  function buildTeamExtras(root) {
    var links = el('div', ''); links.style.cssText = 'display:flex;flex-direction:column;gap:12px;width:100%';
    root.append(el('h2', 'mb-h2', 'Broken links'), links);
    api('/api/community/link-report').then(function (r) {
      if (!r.ok) { links.append(el('p', 'ob-note', r.data.error || 'Link reports didn’t load.')); return; }
      if (!r.data.items.length) links.append(el('p', 'ob-note', 'No broken links reported on member resources. Opportunity Board links come in with the posting corrections.'));
      r.data.items.forEach(function (x) {
        var c = el('div', 'mb-row');
        c.append(el('b', '', x.section + (x.label ? ': ' + x.label : '')));
        if (x.url) c.append(el('span', 'ob-note', x.url));
        c.append(el('span', 'ob-note', 'Reported by ' + x.by + ', ' + ago(x.created_at) + (x.note ? ': ' + x.note : '')));
        var a = el('div', 'mb-actions');
        a.append(btn('ob-btn', 'Fixed or checked', function () { api('/api/community/link-report', { resolve: x.id }).then(function () { c.remove(); }); }));
        c.append(a); links.append(c);
      });
    });

    var evs = el('div', ''); evs.style.cssText = 'display:flex;flex-direction:column;gap:12px;width:100%';
    root.append(el('h2', 'mb-h2', 'Events to review'), evs);
    api('/api/community/events').then(function (r) {
      if (!r.ok) { evs.append(el('p', 'ob-note', r.data.error || 'Events didn’t load.')); return; }
      if (!r.data.queue.length) evs.append(el('p', 'ob-note', 'No events waiting.'));
      r.data.queue.forEach(function (e) {
        var c = eventRow(e);
        var note = el('input', 'cm-sel'); note.placeholder = 'Note to her if you decline (optional)'; note.maxLength = 400;
        var a = el('div', 'mb-actions');
        a.append(btn('ob-btn', 'Approve', function () { api('/api/community/events', { review: e.id, decision: 'approve' }).then(function (x) { if (x.ok) c.remove(); else alert(x.data.error || 'That didn’t save.'); }); }));
        a.append(btn('mb-ghost', 'Decline', function () { api('/api/community/events', { review: e.id, decision: 'decline', note: note.value }).then(function (x) { if (x.ok) c.remove(); else alert(x.data.error || 'That didn’t save.'); }); }));
        c.append(note, a); evs.append(c);
      });
      evs.append(btn('mb-ghost', 'Open the calendar', eventsSheet));
    });

    var sp = el('div', ''); sp.style.cssText = 'display:flex;flex-direction:column;gap:12px;width:100%';
    root.append(el('h2', 'mb-h2', 'Member spotlights'), sp);
    function drawSpot() {
      sp.replaceChildren();
      api('/api/community/spotlight').then(function (r) {
        if (!r.ok) { sp.append(el('p', 'ob-note', r.data.error || 'Spotlights didn’t load.')); return; }
        sp.append(el('p', 'ob-note', 'Only members who turned on spotlights in their profile can be featured. She approves the exact words before anything is posted, and it posts only in Announcements.'));
        var LBL = { draft: 'Draft', sent: 'Waiting on her', approved: 'She approved it', changes: 'She asked for changes', declined: 'She said no', published: 'Posted' };
        r.data.items.forEach(function (x) {
          var c = el('div', 'mb-row');
          c.append(el('b', '', (x.member ? x.member.name : 'Former member') + ' · ' + (LBL[x.status] || x.status)));
          if (x.member_note) c.append(el('span', 'ob-note', 'Her note: ' + x.member_note));
          var t = el('textarea', 'cm-sel'); t.value = x.body; t.maxLength = 2000; t.style.cssText = 'width:100%;min-height:90px'; t.disabled = x.status === 'published' || x.status === 'declined';
          var m = el('p', 'cm-msg'); m.hidden = true;
          var a = el('div', 'mb-actions');
          function act(body) { api('/api/community/spotlight', body).then(function (res) { if (!res.ok) { say(m, res.data.error || 'That didn’t save.', false); return; } drawSpot(); }); }
          if (!t.disabled) a.append(btn('mb-ghost', 'Save words', function () { act({ update: x.id, body: t.value }); }));
          if (x.status === 'draft' || x.status === 'changes') a.append(btn('ob-btn', 'Send to her to approve', function () { if (t.value !== x.body) { say(m, 'Save your changes first.', false); return; } act({ send: x.id }); }));
          if (x.status === 'approved') a.append(btn('ob-btn', 'Post in Announcements', function () { if (t.value !== x.body) { say(m, 'You changed the words. Save them and send them back to her first.', false); return; } if (confirm('Post this spotlight in Announcements now?')) act({ publish: x.id }); }));
          if (x.status !== 'published') a.append(btn('cm-link', 'Delete', function () { if (confirm('Delete this spotlight?')) act({ delete: x.id }); }));
          if (x.post_id) { var g = el('a', 'mb-ghost', 'See the post'); g.href = '#post-' + x.post_id; a.append(g); }
          c.append(t, a, m); sp.append(c);
        });
        // Start a new one
        var add = el('details', ''); add.append(el('summary', '', 'Write a spotlight'));
        var f = el('div', 'cm-form'); f.style.padding = '12px 0';
        var who = el('select', 'cm-sel'); who.setAttribute('aria-label', 'Member');
        if (!r.data.optedIn.length) who.append(el('option', '', 'No members have turned on spotlights yet'));
        r.data.optedIn.forEach(function (p) { var o = el('option', '', p.name); o.value = p.id; who.append(o); });
        var body = el('textarea', 'cm-sel'); body.placeholder = 'What makes her shine? Her work, a recent win, what she’s booked.'; body.maxLength = 2000; body.style.cssText = 'width:100%;min-height:110px';
        var m2 = el('p', 'cm-msg'); m2.hidden = true;
        f.append(who, body, btn('ob-btn', 'Save as draft', function () {
          api('/api/community/spotlight', { member: who.value, body: body.value }).then(function (res) { if (res.ok) drawSpot(); else say(m2, res.data.error || 'That didn’t save.', false); });
        }), el('p', 'ob-note', 'Her name is tagged at the end of the post automatically.'), m2);
        add.append(f); sp.append(add);
      });
    }
    drawSpot();
  }


  // Resources: Save, and "Report a broken link" for a section that has links (home.html draws the sections)
  var savedRefs = null;
  function linkReportSheet(ref, title, links) {
    var s = sheet('Report a broken link');
    s.box.append(el('p', 'cm-note', 'Tell the BTGM team which link in “' + title + '” isn’t working. Nothing changes on the page until the team checks it.'));
    var pick = el('select', 'cm-sel'); pick.setAttribute('aria-label', 'Which link');
    links.forEach(function (l) { var o = el('option', '', l.label); o.value = l.url; pick.append(o); });
    if (links.length < 2) pick.hidden = true;
    var note = el('textarea', 'cm-sel'); note.placeholder = 'What happened? (optional)'; note.maxLength = 500; note.style.cssText = 'width:100%;min-height:70px';
    var msg = el('p', 'cm-msg'); msg.hidden = true;
    var go = btn('cm-btn', 'Send', function () {
      go.disabled = true;
      var l = links.filter(function (x) { return x.url === pick.value; })[0] || links[0] || {};
      api('/api/community/link-report', { ref: ref, url: l.url || '', label: l.label || '', note: note.value }).then(function (r) {
        go.disabled = false;
        if (r.ok) thanks(s, 'Thank you', 'The BTGM team will check the link.'); else say(msg, r.data.error || 'That didn’t send.', false);
      });
    });
    s.box.append(pick, note, go, msg);
  }
  function resourceTools(ref, title, links) {
    var row = el('div', 'cm-row cm-restools');
    var sv = btn('cm-link', 'Save', function () { saveResource(ref, sv); }); sv.setAttribute('aria-pressed', 'false');
    function mark() { if (savedRefs && savedRefs.indexOf(ref) > -1) { sv.setAttribute('aria-pressed', 'true'); sv.textContent = 'Saved'; } }
    if (savedRefs) mark();
    else {
      savedRefs = [];
      api('/api/community/saved').then(function (r) {
        if (r.ok) r.data.items.forEach(function (x) { if (x.kind === 'resource') savedRefs.push(x.ref); });
        [].forEach.call(document.querySelectorAll('.cm-restools'), function (n) { if (n.btgmMark) n.btgmMark(); });
      });
    }
    row.btgmMark = mark;
    row.append(sv);
    if (links && links.length) row.append(btn('cm-link', 'Report a broken link', function () { linkReportSheet(ref, title, links); }));
    return row;
  }
  // ---- routing for alert links ------------------------------------------------------------------
  function openPost(id) {
    var have = document.querySelector('[data-post="' + id + '"]');
    if (have) { have.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (have.openThread) have.openThread(); return; }
    api('/api/community/feed?post=' + encodeURIComponent(id)).then(function (r) {
      if (!r.ok || !r.data.items.length) return;
      var card = postCard(r.data.items[0]); var list = $('cm-list'); list.insertBefore(card, list.firstChild);
      card.scrollIntoView({ behavior: 'smooth', block: 'start' }); card.openThread();
    });
  }

  // ---- start -------------------------------------------------------------------------------------
  var started = false;
  window.BTGMCommunity = {
    init: function (me) {
      if (started) return; started = true;
      S.me = me;
      var bell = $('cm-bell'); if (bell) bell.addEventListener('click', function () { loadAlerts().then(openAlerts); });
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () {});
      refreshProfile().then(function () {
        if (!S.opts) { $('cm-feed').replaceChildren(el('p', 'ob-note', 'The Feed isn’t available right now. Please refresh in a minute.')); return; }
        buildFeed(); reloadFeed(); buildProfile(); buildMod(); loadAlerts(); clipCheck(); loadBeta(); reportInstalled();
        try { var tz = Intl.DateTimeFormat().resolvedOptions().timeZone; if (tz) api('/api/community/alerts', { tz: tz }); } catch (e) {}
        var u = new URL(location.href);
        var share = u.searchParams.get('share'), note = u.searchParams.get('note');
        if (share || note) { history.replaceState(null, '', '/members/home#feed'); composer({ link: share || '', text: note || '' }); }
        else if (!S.guidelines && (location.hash === '' || location.hash === '#feed')) guidelines();
        window.BTGMCommunity.route();
      });
      setInterval(loadAlerts, 120000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) loadAlerts(); });
    },
    refreshTeam: function () { if (S.opts && S.me && S.me.isTeam) buildMod(); },
    refreshBeta: function () { if (S.opts) loadBeta(); },
    route: function () {
      var h = location.hash.slice(1);
      if (h.indexOf('post-') === 0 && S.opts) openPost(h.slice(5));
      if (h === 'alerts') { history.replaceState(null, '', '#feed'); loadAlerts().then(openAlerts); }
      if (h === 'events' && S.opts) { history.replaceState(null, '', '#feed'); eventsSheet(); }
      if (h.indexOf('spotlight-') === 0 && S.opts) { var sid = h.slice(10); history.replaceState(null, '', '#feed'); spotlightSheet(sid); }
    },
    saveResource: saveResource,
    resourceTools: function (ref, title, links) { return S.me ? resourceTools(ref, title, links) : null; },
    thread: thread,
    openProfile: openProfile,
    ui: { el: el, btn: btn, api: api, sheet: sheet, say: say, ago: ago, profileView: profileView, initials: initials },
  };
})();
