(function () {
  'use strict';

  var CFG = window.SITE_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var nf = new Intl.NumberFormat('el-GR');
  var OP_COLORS = ['#6dff6a', '#ff6b5e', '#4dd2ff', '#ffd400'];
  var RAD = Math.PI / 180;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var toastTimer;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3800);
  }

  // ---------- καρτέλες ----------
  var TABS = ['xartis', 'aktinovolia', 'odigos', 'stirixi', 'dedomena'];
  var map = null;
  function route() {
    var t = location.hash.slice(1);
    if (TABS.indexOf(t) < 0) t = 'xartis';
    TABS.forEach(function (id) { $('#view-' + id).hidden = id !== t; });
    document.querySelectorAll('.tabs a').forEach(function (a) {
      var on = a.dataset.tab === t;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
    if (t === 'xartis' && map) { map.invalidateSize(); draw(); }
  }
  window.addEventListener('hashchange', route);

  // ---------- στήριξη ----------
  (function () {
    var amount = 5, btn = $('#donate-btn'), note = $('#donate-note');
    document.querySelectorAll('.tier').forEach(function (t) {
      t.addEventListener('click', function () {
        amount = +t.dataset.amount;
        document.querySelectorAll('.tier').forEach(function (o) {
          o.classList.toggle('on', o === t);
          o.setAttribute('aria-checked', o === t);
        });
        btn.textContent = 'Δωρεά ' + amount + ' €';
        note.hidden = true;
      });
    });
    btn.addEventListener('click', function () {
      if (CFG.donationUrl) {
        window.open(CFG.donationUrl.replace('{amount}', amount), '_blank', 'noopener');
      } else {
        note.textContent = 'Οι δωρεές δεν έχουν ενεργοποιηθεί ακόμη.';
        note.hidden = false;
      }
    });
  })();

  // =====================================================================
  //  ΧΑΡΤΗΣ
  // =====================================================================
  var P = null;            // δεδομένα σε στήλες
  var N = 0;
  var enabled = [true, true, true, true];
  var showDensity = true;
  var canvas, ctx, heat, hctx, sx, sy;
  var probeLayer, selMarker;

  function initMap() {
    map = L.map('map', {
      zoomControl: false, minZoom: 6, maxZoom: 18,
      maxBounds: [[32.5, 16], [43.5, 32.5]], maxBoundsViscosity: 0.8
    });
    map.fitBounds([[34.8, 19.6], [41.75, 28.3]]);
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · θέσεις κεραιών: <a href="https://keraies.eett.gr" target="_blank" rel="noopener">ΕΕΤΤ</a>'
    }).addTo(map);

    canvas = L.DomUtil.create('canvas', 'dots', map.getPanes().overlayPane);
    ctx = canvas.getContext('2d');
    heat = document.createElement('canvas');
    hctx = heat.getContext('2d', { willReadFrequently: true });
    probeLayer = L.layerGroup().addTo(map);

    var raf = 0;
    function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; draw(); }); }
    map.on('move zoom resize', schedule);
    map.on('zoomanim', function () { canvas.style.visibility = 'hidden'; });
    map.on('zoomend moveend', function () { canvas.style.visibility = ''; schedule(); });

    map.on('click', function (e) {
      var i = hit(e.containerPoint, 13);
      if (i >= 0) select(i); else probe(e.latlng);
    });
    map.on('mousemove', function (e) {
      map.getContainer().style.cursor = hit(e.containerPoint, 9) >= 0 ? 'pointer' : 'crosshair';
    });
  }

  // Παλέτα πυκνότητας: μία απόχρωση, από αχνό σε φωτεινό. Δείχνει πλήθος, όχι κίνδυνο.
  var PAL = (function () {
    var lo = [70, 96, 190], hi = [226, 232, 255];
    var out = new Uint8ClampedArray(256 * 4);
    for (var a = 0; a < 256; a++) {
      var t = a / 255;
      out[a * 4] = lo[0] + (hi[0] - lo[0]) * t;
      out[a * 4 + 1] = lo[1] + (hi[1] - lo[1]) * t;
      out[a * 4 + 2] = lo[2] + (hi[2] - lo[2]) * t;
      out[a * 4 + 3] = a ? Math.min(150, 22 + t * 170) : 0;
    }
    return out;
  })();
  // αδιαφάνεια ανά κεραία στο στρώμα πυκνότητας, για ζουμ 6 έως 18
  var HEAT_A = [0.02, 0.025, 0.035, 0.05, 0.07, 0.08, 0.08, 0.08, 0.08, 0.09, 0.1, 0.11, 0.12];
  var spriteR = 0, sprite = null;
  function getSprite(r) {
    if (r === spriteR) return sprite;
    sprite = document.createElement('canvas');
    sprite.width = sprite.height = r * 2;
    var c = sprite.getContext('2d'), g = c.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, r * 2, r * 2);
    spriteR = r;
    return sprite;
  }

  function draw() {
    if (!map || !P) return;
    var size = map.getSize();
    if (!size.x || !size.y) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size.x * dpr || canvas.height !== size.y * dpr) {
      canvas.width = size.x * dpr; canvas.height = size.y * dpr;
      canvas.style.width = size.x + 'px'; canvas.style.height = size.y + 'px';
    }
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
    var z = map.getZoom(), scale = 256 * Math.pow(2, z), o = map.getPixelBounds().min;
    var i, w = size.x, h = size.y;
    for (i = 0; i < N; i++) { sx[i] = P.mx[i] * scale - o.x; sy[i] = P.my[i] * scale - o.y; }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (showDensity) {
      var K = 4, hw = Math.ceil(w / K), hh = Math.ceil(h / K);
      if (heat.width !== hw || heat.height !== hh) { heat.width = hw; heat.height = hh; }
      hctx.clearRect(0, 0, hw, hh);
      var mpp = 156543.03392 * Math.cos(map.getCenter().lat * RAD) / Math.pow(2, z);
      // η ακτίνα μικραίνει όσο πλησιάζεις, αλλιώς οι πόλεις γίνονται μία ενιαία κηλίδα
      var meters = z <= 10 ? 1400 : 1400 * Math.pow(0.72, z - 10);
      var rpx = Math.max(18, Math.min(120, meters / mpp));
      var r = Math.max(3, Math.round(rpx / K)), sp = getSprite(r);
      hctx.globalAlpha = HEAT_A[Math.max(6, Math.min(18, Math.round(z))) - 6];
      for (i = 0; i < N; i++) {
        if (!enabled[P.op[i]]) continue;
        var x = sx[i], y = sy[i];
        if (x < -rpx || y < -rpx || x > w + rpx || y > h + rpx) continue;
        hctx.drawImage(sp, x / K - r, y / K - r);
      }
      hctx.globalAlpha = 1;
      var img = hctx.getImageData(0, 0, hw, hh), d = img.data;
      for (i = 3; i < d.length; i += 4) {
        var a = d[i];
        if (a) { var p = a * 4; d[i - 3] = PAL[p]; d[i - 2] = PAL[p + 1]; d[i - 1] = PAL[p + 2]; d[i] = PAL[p + 3]; }
      }
      hctx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(heat, 0, 0, hw * K, hh * K);
    }

    var rad = z < 8 ? 1 : z < 10 ? 1.5 : z < 12 ? 2.4 : z < 14 ? 3.6 : z < 16 ? 5 : 6.5;
    for (var op = 3; op >= 0; op--) {
      if (!enabled[op]) continue;
      ctx.beginPath();
      for (i = 0; i < N; i++) {
        if (P.op[i] !== op) continue;
        var px = sx[i], py = sy[i];
        if (px < -8 || py < -8 || px > w + 8 || py > h + 8) continue;
        if (rad < 2) ctx.rect(px - rad, py - rad, rad * 2, rad * 2);
        else { ctx.moveTo(px + rad, py); ctx.arc(px, py, rad, 0, 6.2832); }
      }
      ctx.fillStyle = OP_COLORS[op];
      ctx.globalAlpha = z < 9 ? 0.8 : 0.95;
      ctx.fill();
      if (rad >= 2.4) { ctx.globalAlpha = 0.9; ctx.lineWidth = 1; ctx.strokeStyle = '#061006'; ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }

  function hit(pt, maxPx) {
    if (!P) return -1;
    var best = -1, bd = maxPx * maxPx;
    for (var i = 0; i < N; i++) {
      if (!enabled[P.op[i]]) continue;
      var dx = sx[i] - pt.x, dy = sy[i] - pt.y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  function fmtDist(km) {
    return km < 1 ? nf.format(Math.round(km * 100) * 10) + ' μ.' : nf.format(Math.round(km * 10) / 10) + ' χλμ.';
  }
  function holder(i) { return P.companies[P.co[i]] || 'Άγνωστος κάτοχος'; }

  // ---------- στοιχεία κεραίας ----------
  function clearSel() { if (selMarker) { map.removeLayer(selMarker); selMarker = null; } }
  function select(i) {
    clearSel();
    selMarker = L.marker([P.lat[i], P.lng[i]], {
      interactive: false, icon: L.divIcon({ className: 'pin-sel', iconSize: [44, 44] })
    }).addTo(map);
    var code = P.code[i], year = P.year[i];
    var html = '<div class="dossier"><button class="close" type="button" aria-label="Κλείσιμο">×</button>' +
      '<p class="tag">Κεραία' + (code ? ' · κωδικός θέσης ' + esc(code) : '') + '</p>' +
      '<h2>' + esc(holder(i)) + '</h2>' +
      '<dl class="rows">' +
      '<dt>Διεύθυνση</dt><dd>' + esc(P.addr[i] || '—') + '</dd>' +
      '<dt>Δήμος</dt><dd>' + esc(P.munis[P.mu[i]]) + '</dd>' +
      '<dt>Καθεστώς</dt><dd>' + esc(P.cats[P.cat[i]]) + '</dd>' +
      (year ? '<dt>Έτος πράξης</dt><dd>' + year + '</dd>' : '') +
      '<dt>Θέση</dt><dd>' + P.lat[i].toFixed(5) + ', ' + P.lng[i].toFixed(5) + '</dd>' +
      '</dl><p class="advice">Το μητρώο δεν δημοσιεύει ισχύ εκπομπής ή τεχνολογία. ' +
      (code
        ? 'Οι πραγματικές τιμές βρίσκονται στις <a target="_blank" rel="noopener" href="https://services.eeae.gr/index.php?option=com_tmiamap&amp;view=station&amp;ceett=' + encodeURIComponent(code) + '">μετρήσεις της ΕΕΑΕ για αυτή τη θέση</a>, και η άδεια με τα έγγραφά της στην <a target="_blank" rel="noopener" href="https://keraies.eett.gr/anazhthsh.php">Πύλη της ΕΕΤΤ</a> (αναζήτηση με τον κωδικό θέσης).'
        : 'Η εγγραφή με τα έγγραφά της βρίσκεται στην <a target="_blank" rel="noopener" href="https://keraies.eett.gr/anazhthsh.php">Πύλη της ΕΕΤΤ</a>.') + '</p>' +
      '<div class="card-actions"><button type="button" data-act="probe">Κεραίες γύρω της</button>' +
      '<a class="alt" target="_blank" rel="noopener" href="https://www.google.com/maps?q=' + P.lat[i] + ',' + P.lng[i] + '">Google Maps</a></div></div>';
    var panel = $('#panel');
    panel.innerHTML = html;
    $('.close', panel).addEventListener('click', resetPanel);
    $('[data-act=probe]', panel).addEventListener('click', function () { probe(L.latLng(P.lat[i], P.lng[i])); });
    reveal();
  }

  function resetPanel() {
    clearSel();
    probeLayer.clearLayers();
    $('#panel').innerHTML = '<div class="hint"><h2>Έλεγχος σημείου</h2><p>Πάτα σε <strong>οποιοδήποτε σημείο του χάρτη</strong> για να δεις πόσες κεραίες υπάρχουν γύρω του, ή <strong>πάνω σε κεραία</strong> για τα στοιχεία της.</p></div>';
  }
  function reveal() {
    if (window.matchMedia('(max-width: 900px)').matches) {
      window.scrollTo({ top: 0, behavior: 'smooth' });   // ο χάρτης και η αρχή της κάρτας μαζί στην οθόνη
    } else {
      $('#side').scrollTo({ top: Math.max(0, $('#panel').offsetTop - 16), behavior: 'smooth' });
    }
  }

  // ---------- έλεγχος σημείου ----------
  function probe(latlng) {
    clearSel();
    var lat = latlng.lat, lng = latlng.lng, cos = Math.cos(lat * RAD);
    var c300 = 0, c1 = 0, c3 = 0, near = [];
    for (var i = 0; i < N; i++) {
      var dy = (P.lat[i] - lat) * 111.32;
      if (dy > 60 || dy < -60) continue;
      var dx = (P.lng[i] - lng) * 111.32 * cos, d = Math.sqrt(dx * dx + dy * dy);
      if (d > 60) continue;
      if (d <= 3) { c3++; if (d <= 1) { c1++; if (d <= 0.3) c300++; } }
      if (near.length < 5 || d < near[near.length - 1].d) {
        near.push({ i: i, d: d });
        near.sort(function (a, b) { return a.d - b.d; });
        if (near.length > 5) near.pop();
      }
    }

    probeLayer.clearLayers();
    L.circle(latlng, { radius: 1000, color: '#ffd400', weight: 1.5, dashArray: '6 6', fillColor: '#ffd400', fillOpacity: 0.04, interactive: false }).addTo(probeLayer);
    near.forEach(function (n) {
      if (n.d > 3) return;
      L.polyline([latlng, [P.lat[n.i], P.lng[n.i]]], { color: '#ffd400', weight: 1.3, opacity: 0.8, interactive: false }).addTo(probeLayer);
    });
    L.marker(latlng, { interactive: false, icon: L.divIcon({ className: 'pin-you', iconSize: [22, 22] }) }).addTo(probeLayer);

    var title = c1 === 1 ? '1 κεραία σε ακτίνα 1 χλμ.' : nf.format(c1) + ' κεραίες σε ακτίνα 1 χλμ.';
    var list = near.length
      ? '<p class="sep off">Οι κοντινότερες</p><ul class="near">' + near.map(function (n, k) {
          return '<li><button type="button" data-k="' + k + '"><span>' + esc(holder(n.i)) + '</span><b>' + fmtDist(n.d) + '</b></button></li>';
        }).join('') + '</ul>'
      : '<p>Καμία κεραία του μητρώου σε ακτίνα 60 χιλιομέτρων.</p>';
    var panel = $('#panel');
    panel.innerHTML = '<div class="probe">' +
      '<button class="close" type="button" aria-label="Κλείσιμο">×</button>' +
      '<p class="tag">Σημείο · ' + lat.toFixed(4) + ', ' + lng.toFixed(4) + '</p>' +
      '<h2>' + title + '</h2>' +
      '<div class="facts"><div><b>' + nf.format(c300) + '</b><span>στα 300 μ.</span></div><div><b>' + nf.format(c1) + '</b><span>στο 1 χλμ.</span></div><div><b>' + nf.format(c3) + '</b><span>στα 3 χλμ.</span></div></div>' +
      list +
      '<p class="advice">Το πλήθος των κεραιών δεν δείχνει πόση ακτινοβολία δέχεται το σημείο· αυτό εξαρτάται από την ισχύ, το ύψος και την κατεύθυνση κάθε κεραίας. Για πραγματικές τιμές, άνοιξε μια κεραία και δες τις μετρήσεις της ΕΕΑΕ.</p>' +
      '<div class="card-actions"><button type="button" data-act="share">Κοινοποίηση</button>' +
      '<a class="alt" href="#aktinovolia">Τι ισχύει για την ακτινοβολία</a></div></div>';
    $('.close', panel).addEventListener('click', resetPanel);
    panel.querySelectorAll('.near button').forEach(function (b) {
      b.addEventListener('click', function () { select(near[+b.dataset.k].i); });
    });
    $('[data-act=share]', panel).addEventListener('click', function () {
      var url = location.origin + location.pathname + '?p=' + lat.toFixed(4) + ',' + lng.toFixed(4);
      var text = title + ' Δες τις κεραίες γύρω από το δικό σου σημείο:';
      if (navigator.share) {
        navigator.share({ title: 'Κεραίες Κοντά Μου', text: text, url: url }).catch(function () {});
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(text + ' ' + url).then(function () { toast('Ο σύνδεσμος αντιγράφηκε.'); });
      } else {
        toast(url);
      }
    });
    reveal();
  }

  // ---------- αναζήτηση δήμου ----------
  var GL = { α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o' };
  function norm(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ').replace(/[^a-zα-ω0-9]+/g, ' ').trim();
  }
  function latin(s) { return s.replace(/[α-ω]/g, function (c) { return GL[c] || c; }); }
  var MUNI = [];   // {name, n, ops, bounds, key, key2, rank}

  function muniCard(m) {
    clearSel(); probeLayer.clearLayers();
    map.fitBounds(m.bounds, { maxZoom: 14, padding: [30, 30] });
    var rows = P.operators.map(function (name, op) {
      return '<dt>' + esc(name) + '</dt><dd>' + nf.format(m.ops[op]) + '</dd>';
    }).join('');
    var panel = $('#panel');
    panel.innerHTML = '<div class="dossier"><button class="close" type="button" aria-label="Κλείσιμο">×</button>' +
      '<p class="tag">Δήμος</p><h2>' + esc(m.name) + '</h2>' +
      '<div class="facts two"><div><b>' + nf.format(m.n) + '</b><span>κεραίες</span></div><div><b>' + m.rank + 'ος</b><span>από ' + MUNI.length + ' δήμους, κατά πλήθος</span></div></div>' +
      '<dl class="rows">' + rows + '</dl>' +
      '<p class="advice">Πάτα σε ένα σημείο του χάρτη για τις κεραίες γύρω του.</p></div>';
    $('.close', panel).addEventListener('click', resetPanel);
    reveal();
  }

  // Διευθύνσεις και ταχυδρομικοί κώδικες: υπηρεσία Photon (δεδομένα OpenStreetMap).
  var GEO_URL = 'https://photon.komoot.io/api/';
  function geocode(text, signal) {
    var url = GEO_URL + '?limit=8&bbox=19.3,34.7,29.7,41.8&q=' + encodeURIComponent(text);
    function once() {
      return fetch(url, { signal: signal }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    }
    function again(e) { if (e.name === 'AbortError') throw e; return once(); }   // έως δύο επαναλήψεις σε αποτυχία δικτύου
    return once().catch(again).catch(again).then(function (d) {
      var seen = {}, out = [];
      (d.features || []).forEach(function (f) {
        var p = f.properties || {}, c = f.geometry && f.geometry.coordinates;
        if (!c || p.countrycode !== 'GR') return;
        var postal = p.osm_value === 'postcode';
        var name = postal ? 'Τ.Κ. ' + p.name : p.street ? p.street + (p.housenumber ? ' ' + p.housenumber : '') : p.name;
        if (!name) return;
        var where = [p.district !== name && !p.street && !postal ? p.district : '', p.city || p.county || '', postal ? '' : p.postcode || '']
          .filter(Boolean).join(', ');
        var key = name + '|' + where;
        if (seen[key]) return;
        seen[key] = 1;
        out.push({ place: true, name: name, where: where, lat: c[1], lng: c[0],
          kind: postal ? 'Τ.Κ.' : (p.street || p.type === 'street' || p.type === 'house') ? 'διεύθυνση' : 'τοποθεσία',
          zoom: postal ? 14 : (p.housenumber || p.type === 'house') ? 17 : p.type === 'street' ? 16 : 15 });
      });
      return out.slice(0, 5);
    });
  }

  function initSearch() {
    var q = $('#q'), box = $('#suggest'), cur = -1, munis = [], places = [], found = [];
    var timer = 0, ctrl = null, pending = null, status = '';
    function render() {
      found = munis.concat(places);
      var html = found.map(function (m, k) {
        return '<li role="option" data-k="' + k + '"' + (k === cur ? ' class="on"' : '') + '><span>' + esc(m.name) +
          (m.place && m.where ? ' <em>' + esc(m.where) + '</em>' : '') + '</span><small>' +
          (m.place ? m.kind : nf.format(m.n) + ' κεραίες') + '</small></li>';
      }).join('');
      if (status) html += '<li class="status" aria-disabled="true">' + esc(status) + '</li>';
      box.innerHTML = html;
      box.hidden = !html;
    }
    function clear() { munis = []; places = []; status = ''; cur = -1; render(); }
    function go(m) {
      q.value = m.name; clear(); q.blur();
      if (m.place) {
        var ll = L.latLng(m.lat, m.lng);
        map.setView(ll, m.zoom);
        probe(ll);
      } else muniCard(m);
    }
    function lookup(text) {
      if (ctrl) ctrl.abort();
      ctrl = window.AbortController ? new AbortController() : null;
      status = 'Αναζήτηση διεύθυνσης…'; render();
      pending = geocode(text, ctrl && ctrl.signal).then(function (res) {
        places = res;
        status = res.length || munis.length ? '' : 'Δεν βρέθηκε. Δοκίμασε οδό και πόλη, ή τον ταχυδρομικό κώδικα.';
        render();
        return res;
      }).catch(function (e) {
        if (e.name === 'AbortError') return [];
        places = []; status = 'Η αναζήτηση διεύθυνσης δεν απάντησε. Δοκίμασε ξανά.'; render();
        return [];
      });
      return pending;
    }
    q.addEventListener('input', function () {
      var raw = q.value.trim(), s = norm(raw), s2 = latin(s);
      cur = -1; places = []; status = '';
      clearTimeout(timer); timer = 0;
      if (ctrl) ctrl.abort();
      pending = null;
      munis = s.length < 2 || /^\d/.test(s) ? [] : MUNI.filter(function (m) { return m.key.indexOf(s) >= 0 || m.key2.indexOf(s2) >= 0; })
        .sort(function (a, b) { return (a.key.indexOf(s) === 0 ? 0 : 1) - (b.key.indexOf(s) === 0 ? 0 : 1) || b.n - a.n; }).slice(0, 4);
      render();
      var digits = raw.replace(/\s/g, '');
      if (/^\d+$/.test(digits) ? digits.length === 5 : raw.length >= 4) {
        timer = setTimeout(function () { timer = 0; lookup(raw); }, 450);
      }
    });
    q.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!found.length) return;
        cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length;
        render(); e.preventDefault();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (cur >= 0 && found[cur]) { go(found[cur]); return; }
        if (found.length && !timer && !status) { go(found[0]); return; }
        // η αναζήτηση διεύθυνσης δεν έχει τελειώσει: περίμενέ την και πήγαινε στο πρώτο αποτέλεσμα
        var raw = q.value.trim();
        if (raw.length < 2) return;
        clearTimeout(timer); timer = 0;
        (pending || lookup(raw)).then(function () { if (found.length) go(found[0]); });
      } else if (e.key === 'Escape') { clear(); }
    });
    box.addEventListener('mousedown', function (e) {
      var li = e.target.closest('li[data-k]');
      if (li) { e.preventDefault(); go(found[+li.dataset.k]); }
    });
    q.addEventListener('focus', function () { if (found.length || status) box.hidden = false; });
    q.addEventListener('blur', function () { setTimeout(function () { box.hidden = true; }, 150); });

    $('#locate').addEventListener('click', function () {
      if (!navigator.geolocation) { toast('Η συσκευή δεν δίνει τοποθεσία. Πάτα το σημείο στον χάρτη.'); return; }
      toast('Εντοπισμός θέσης…');
      navigator.geolocation.getCurrentPosition(function (pos) {
        var ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
        map.setView(ll, 15);
        probe(ll);
      }, function () {
        toast('Δεν δόθηκε πρόσβαση στην τοποθεσία. Πάτα το σημείο στον χάρτη.');
      }, { enableHighAccuracy: true, timeout: 10000 });
    });
  }

  function initLists() {
    var by = MUNI.slice().sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name, 'el'); });
    by.forEach(function (m, k) { m.rank = k + 1; });
    function fill(sel, arr) {
      var ol = $(sel);
      arr.forEach(function (m) {
        var li = document.createElement('li'), b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = '<span>' + esc(m.name) + '</span><b>' + nf.format(m.n) + '</b>';
        b.addEventListener('click', function () { muniCard(m); });
        li.appendChild(b); ol.appendChild(li);
      });
    }
    fill('#worst', by.slice(0, 6));
    fill('#best', by.slice(-6).reverse());
  }

  function initChips() {
    var counts = [0, 0, 0, 0], wrap = $('#chips');
    for (var i = 0; i < N; i++) counts[P.op[i]]++;
    P.operators.forEach(function (name, op) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.style.setProperty('--c', OP_COLORS[op]);
      b.setAttribute('aria-pressed', 'true');
      b.innerHTML = '<i></i>' + esc(name) + ' <small>' + nf.format(counts[op]) + '</small>';
      b.addEventListener('click', function () {
        enabled[op] = !enabled[op];
        b.setAttribute('aria-pressed', enabled[op]);
        draw();
      });
      wrap.appendChild(b);
    });
    $('#zones').addEventListener('change', function (e) {
      showDensity = e.target.checked;
      $('#legend').hidden = !showDensity;
      draw();
    });
  }

  function load(data) {
    var pts = data.points;
    N = pts.length;
    P = {
      lat: new Float64Array(N), lng: new Float64Array(N), mx: new Float64Array(N), my: new Float64Array(N),
      op: new Uint8Array(N), co: new Uint16Array(N), cat: new Uint8Array(N), mu: new Uint16Array(N), year: new Uint16Array(N),
      code: new Array(N), addr: new Array(N),
      operators: data.operators, companies: data.companies, cats: data.categories, munis: data.municipalities
    };
    sx = new Float32Array(N); sy = new Float32Array(N);
    var agg = {};
    for (var i = 0; i < N; i++) {
      var p = pts[i], lat = p[0], lng = p[1], s = Math.sin(lat * RAD);
      P.lat[i] = lat; P.lng[i] = lng;
      P.mx[i] = (lng + 180) / 360;
      P.my[i] = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
      P.op[i] = p[2]; P.co[i] = p[3]; P.cat[i] = p[4]; P.mu[i] = p[5];
      P.code[i] = p[6] || ''; P.addr[i] = p[7] || ''; P.year[i] = p[8] || 0;
      var a = agg[p[5]] || (agg[p[5]] = { n: 0, lats: [], lngs: [], ops: [0, 0, 0, 0] });
      a.n++; a.lats.push(lat); a.lngs.push(lng); a.ops[p[2]]++;
    }
    // όρια δήμου χωρίς τις ακραίες (λάθος δηλωμένες) θέσεις
    function span(arr) {
      arr.sort(function (x, y) { return x - y; });
      var cut = arr.length >= 20 ? Math.floor(arr.length * 0.03) : 0;
      return [arr[cut], arr[arr.length - 1 - cut]];
    }
    Object.keys(agg).forEach(function (k) {
      var a = agg[k], la = span(a.lats), lo = span(a.lngs), name = P.munis[k], key = norm(name);
      MUNI.push({ name: name, n: a.n, ops: a.ops, key: key, key2: latin(key), rank: 0,
        bounds: [[la[0] - 0.01, lo[0] - 0.01], [la[1] + 0.01, lo[1] + 0.01]] });
    });

    initLists(); initChips(); initSearch();
    $('#count').textContent = nf.format(N);
    $('#total').textContent = nf.format(N);
    var d = (data.updated || '').split('-');
    if (d.length === 3) {
      $('#updated').textContent = d[2] + '/' + d[1] + '/' + d[0];
      $('#updated-top').textContent = d[2] + '/' + d[1] + '/' + d[0];
    }
    $('#loading').hidden = true;
    draw();

    var m = /[?&]p=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(location.search);
    if (m) {
      var ll = L.latLng(+m[1], +m[2]);
      map.setView(ll, 14);
      probe(ll);
    }
  }

  route();
  initMap();
  fetch('data/antennas.json')
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(load)
    .catch(function () { $('#loading').textContent = 'Τα δεδομένα δεν φορτώθηκαν. Ανανέωσε τη σελίδα'; });
})();
