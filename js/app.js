(function () {
  'use strict';

  var CFG = window.PSEK_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var nf = new Intl.NumberFormat('el-GR');
  var OP_COLORS = ['#6dff6a', '#ff4d43', '#4dd2ff', '#ffd400'];
  var RAD = Math.PI / 180;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function store(kind, key, val) {
    try {
      var s = window[kind];
      if (val === undefined) return s.getItem(key);
      s.setItem(key, val);
    } catch (e) { /* ιδιωτική περιήγηση: δεν πειράζει */ }
    return null;
  }

  var toastTimer;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3800);
  }

  // ---------- ticker ----------
  var NEWS = [
    'Νέα κεραία εθεάθη μεταμφιεσμένη σε φοίνικα στη Γλυφάδα. Ο φοίνικας αρνείται να σχολιάσει',
    'Θείος από τη Λάρισα: «Το 5G το ένιωσα στο γόνατο πριν καν το ανάψουν»',
    'Το ρούτερ σου αναβοσβήνει αυτή τη στιγμή. Σύμπτωση; Δεν νομίζουμε',
    'Πηγές μας επιβεβαιώνουν: τα περιστέρια φορτίζουν στα καλώδια',
    'Έρευνα (δική μας): όλοι όσοι ήπιαν νερό το 1950 σήμερα ή έχουν κινητό ή δεν ζουν',
    'Ο ξάδερφος που «δουλεύει σε εταιρία» δεν απαντά στα μηνύματα από χθες',
    'Εξαντλήθηκε το αλουμινόχαρτο σε σούπερ μάρκετ της Καλαμάτας. Ξύπνησε ο κόσμος',
    'Γιαγιά στα Τρίκαλα έστειλε μόνη της στίκερ. Η οικογένεια ζητά εξηγήσεις',
    'Έβρεξε πάλι Σάββατο. Το Υπουργείο Καιρού δεν διαψεύδει'
  ];
  (function () {
    var html = NEWS.map(function (n) { return '<span>' + esc(n) + '</span>'; }).join('');
    $('#ticker').innerHTML = html + html;
  })();

  // ---------- καρτέλες ----------
  var TABS = ['xartis', 'kindynoi', 'prostasia', 'dorees', 'alitheia'];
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

  // ---------- εισαγωγή ----------
  (function () {
    var intro = $('#intro');
    if (store('sessionStorage', 'psek-intro') || /[?&]p=/.test(location.search)) return;
    intro.hidden = false;
    function close() { intro.hidden = true; store('sessionStorage', 'psek-intro', '1'); }
    $('#intro-go').addEventListener('click', close);
    $('#intro-hat').addEventListener('click', function () {
      close();
      toast('Σωστός. Η γυαλιστερή πλευρά προς τα έξω, μην το ξεχνάς.');
    });
    $('#intro-go').focus();
  })();

  // ---------- προστασία: λίστα θωράκισης ----------
  (function () {
    var tips = [].slice.call(document.querySelectorAll('.tip'));
    var done = [];
    try { done = JSON.parse(store('localStorage', 'psek-tips') || '[]'); } catch (e) { done = []; }
    var MSG = [
      [0, 'Εντελώς εκτεθειμένος. Σε βλέπουν και από το διάστημα.'],
      [1, 'Κάτι κάνεις. Η κεραία χαμογελάει συγκαταβατικά.'],
      [34, 'Αρχίζεις και χάνεσαι από το ραντάρ. Η μάνα σου ακόμα σε βρίσκει.'],
      [67, 'Σχεδόν αόρατος. Σου κόβεται το ίντερνετ, καλό σημάδι.'],
      [100, 'Πλήρης θωράκιση. Δεν σε βρίσκει ούτε η εφορία. (Σε βρίσκει.)']
    ];
    function render() {
      var n = 0;
      tips.forEach(function (t) {
        var on = done.indexOf(t.dataset.id) >= 0;
        t.classList.toggle('on', on);
        $('.done', t).setAttribute('aria-pressed', on);
        if (on) n++;
      });
      var pct = Math.round(100 * n / tips.length), msg = MSG[0][1];
      MSG.forEach(function (m) { if (pct >= m[0]) msg = m[1]; });
      $('#shield-fill').style.width = pct + '%';
      $('#shield-pct').textContent = pct + '%';
      $('#shield-msg').textContent = msg;
    }
    tips.forEach(function (t) {
      $('.done', t).addEventListener('click', function () {
        var k = done.indexOf(t.dataset.id);
        if (k >= 0) done.splice(k, 1); else done.push(t.dataset.id);
        store('localStorage', 'psek-tips', JSON.stringify(done));
        render();
      });
    });
    render();
  })();

  // ---------- δωρεές ----------
  (function () {
    var amount = 5, btn = $('#donate-btn'), note = $('#donate-note');
    document.querySelectorAll('.tier').forEach(function (t) {
      t.addEventListener('click', function () {
        amount = +t.dataset.amount;
        document.querySelectorAll('.tier').forEach(function (o) {
          o.classList.toggle('on', o === t);
          o.setAttribute('aria-checked', o === t);
        });
        btn.textContent = 'Δώσε ' + amount + ' € στον αγώνα';
        note.hidden = true;
      });
    });
    btn.addEventListener('click', function () {
      if (CFG.donationUrl) {
        window.open(CFG.donationUrl.replace('{amount}', amount), '_blank', 'noopener');
      } else {
        note.textContent = 'Το ταμείο δεν έχει στηθεί ακόμη: ο ταμίας μας ψάχνει λογαριασμό που να μην παρακολουθείται. Ξαναπέρνα σε λίγες μέρες.';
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
  var showZones = true;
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

  var PAL = (function () {
    // 0..255 «πυκνότητα» -> χρώμα: πράσινο, κίτρινο, κόκκινο
    var stops = [[0, 40, 200, 74], [0.3, 255, 212, 0], [0.65, 255, 59, 48], [1, 190, 0, 40]];
    var out = new Uint8ClampedArray(256 * 4);
    for (var a = 0; a < 256; a++) {
      var t = a / 255, k = 0;
      while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
      var s0 = stops[k], s1 = stops[k + 1], u = Math.min(1, Math.max(0, (t - s0[0]) / (s1[0] - s0[0])));
      out[a * 4] = s0[1] + (s1[1] - s0[1]) * u;
      out[a * 4 + 1] = s0[2] + (s1[2] - s0[2]) * u;
      out[a * 4 + 2] = s0[3] + (s1[3] - s0[3]) * u;
      out[a * 4 + 3] = a ? Math.min(165, 26 + t * 190) : 0;
    }
    return out;
  })();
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

    if (showZones) {
      var K = 4, hw = Math.ceil(w / K), hh = Math.ceil(h / K);
      if (heat.width !== hw || heat.height !== hh) { heat.width = hw; heat.height = hh; }
      hctx.clearRect(0, 0, hw, hh);
      var mpp = 156543.03392 * Math.cos(map.getCenter().lat * RAD) / Math.pow(2, z);
      // η «ακτίνα επιρροής» μικραίνει όσο πλησιάζεις, αλλιώς οι πόλεις γίνονται ένα σκέτο κόκκινο
      var meters = z <= 10 ? 1400 : 1400 * Math.pow(0.72, z - 10);
      var rpx = Math.max(18, Math.min(120, meters / mpp));
      var r = Math.max(3, Math.round(rpx / K)), sp = getSprite(r);
      hctx.globalAlpha = Math.max(0.05, Math.min(0.2, 0.05 * Math.pow(1.2, z - 6)));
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

  // ---------- φανταστικά στοιχεία (βλ. «Η αλήθεια») ----------
  var DISGUISE = ['φοίνικας χωρίς χουρμάδες', 'καμινάδα που δεν καπνίζει', 'ηλιακός θερμοσίφωνας', 'καμπαναριό', 'κυπαρίσσι', 'ιστός σημαίας', 'καμία, δεν ντρέπεται καθόλου', 'κεραία τηλεόρασης του ’85', 'πινακίδα «ΠΩΛΕΙΤΑΙ»'];
  var EMIT_MOB = ['όρεξη για σουβλάκι μετά τις 23:00', 'διαφημίσεις για στρώματα', 'την ιδέα «να πάρω καινούριο κινητό»', 'καλημέρες με τριαντάφυλλα στη γιαγιά', 'ξαφνική ανάγκη να δεις τι κάνει η πρώην', 'νύστα στις 15:00', 'την εντύπωση ότι «κάτι ξέχασα»'];
  var EMIT_BC = ['σκυλάδικα και υποσυνείδητες εντολές', 'το ίδιο τραγούδι από το 1997', 'δελτία καιρού γραμμένα από πριν', 'τηλεπωλήσεις κατευθείαν στον ύπνο σου', 'ζώδια με ύποπτη ακρίβεια'];
  function h32(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function fiction(i) {
    var h = h32(P.code[i] + '|' + P.lat[i] + '|' + P.lng[i]), bc = P.op[i] === 3;
    var u = function (n) { return ((h >>> n) & 255) / 255; };
    return {
      power: bc ? 2000 + Math.round(u(0) * 70) * 100 : 40 + Math.round(u(0) * 86) * 10,
      range: (0.4 + u(8) * 4.4).toFixed(1).replace('.', ','),
      disguise: DISGUISE[(h >>> 16) % DISGUISE.length],
      emits: (bc ? EMIT_BC : EMIT_MOB)[(h >>> 20) % (bc ? EMIT_BC : EMIT_MOB).length],
      threat: 1 + (h >>> 27) % 5
    };
  }

  function fmtDist(km) {
    return km < 1 ? nf.format(Math.round(km * 1000 / 10) * 10) + ' μ.' : nf.format(Math.round(km * 10) / 10) + ' χλμ.';
  }

  // ---------- φάκελος κεραίας ----------
  function clearSel() { if (selMarker) { map.removeLayer(selMarker); selMarker = null; } }
  function select(i) {
    clearSel();
    selMarker = L.marker([P.lat[i], P.lng[i]], {
      interactive: false, icon: L.divIcon({ className: 'pin-sel', iconSize: [44, 44] })
    }).addTo(map);
    var f = fiction(i), bars = '';
    for (var k = 1; k <= 5; k++) bars += '<i' + (k <= f.threat ? ' class="on"' : '') + '></i>';
    var code = P.code[i], year = P.year[i];
    var html = '<div class="dossier"><button class="close" type="button" aria-label="Κλείσιμο">×</button>' +
      '<p class="tag">Φάκελος κεραίας' + (code ? ' · ' + esc(code) : '') + '</p>' +
      '<h2>' + esc(P.companies[P.co[i]]) + '</h2>' +
      '<p class="sep off">Επίσημα · μητρώο ΕΕΤΤ</p><dl class="rows">' +
      '<dt>Διεύθυνση</dt><dd>' + esc(P.addr[i] || '—') + '</dd>' +
      '<dt>Δήμος</dt><dd>' + esc(P.munis[P.mu[i]]) + '</dd>' +
      '<dt>Καθεστώς</dt><dd>' + esc(P.cats[P.cat[i]]) + '</dd>' +
      (year ? '<dt>Στα χαρτιά από</dt><dd>' + year + '</dd>' : '') +
      '</dl><p class="sep">Ανεπίσημα · δικές μας πηγές*</p><dl class="rows">' +
      '<dt>Ισχύς ψεκασμού</dt><dd><strong>' + nf.format(f.power) + ' kΨ</strong></dd>' +
      '<dt>Εμβέλεια</dt><dd>' + f.range + ' χλμ. ελέγχου σκέψης</dd>' +
      '<dt>Εκπέμπει</dt><dd>' + esc(f.emits) + '</dd>' +
      '<dt>Μεταμφίεση</dt><dd>' + esc(f.disguise) + '</dd>' +
      '<dt>Απειλή</dt><dd><span class="bars" role="img" aria-label="' + f.threat + ' στα 5">' + bars + '</span></dd>' +
      '</dl><p class="advice">* Βγαλμένα από το μυαλό μας. ' +
      (code ? 'Για αληθινά νούμερα, δες τις <a target="_blank" rel="noopener" href="https://services.eeae.gr/index.php?option=com_tmiamap&amp;view=station&amp;ceett=' + encodeURIComponent(code) + '">μετρήσεις της ΕΕΑΕ για αυτή τη θέση</a>.' : 'Το μητρώο δεν δημοσιεύει ισχύ.') + '</p>' +
      '<div class="card-actions"><button type="button" data-act="probe">Ψεκόμετρο εδώ</button>' +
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
    $('#panel').innerHTML = '<div class="hint"><h2>Ψεκόμετρο</h2><p>Πάτα <strong>οπουδήποτε στον χάρτη</strong> να μάθεις πόσο ψεκάζεσαι, ή <strong>πάνω σε κεραία</strong> για τον φάκελό της.</p></div>';
  }
  function reveal() {
    if (window.matchMedia('(max-width: 900px)').matches) {
      window.scrollTo({ top: 0, behavior: 'smooth' });   // ο χάρτης και η αρχή της κάρτας μαζί στην οθόνη
    } else {
      $('#side').scrollTo({ top: Math.max(0, $('#panel').offsetTop - 16), behavior: 'smooth' });
    }
  }

  // ---------- ψεκόμετρο ----------
  var LEVELS = [
    { max: 0, name: 'Αγνό έδαφος', color: '#1c8a2e', advice: 'Εδώ δεν πιάνει ούτε το 112. Ιδανικό για καταφύγιο, κατσίκες και ησυχία. Μην το πεις πουθενά, θα έρθουν να στήσουν.' },
    { max: 15, name: 'Σχεδόν καθαρός', color: '#5d8f00', advice: 'Σε πιάνουν, αλλά με το ζόρι, όπως το Wi‑Fi στο χωριό. Ένα σκουφάκι από αλουμινόχαρτο αρκεί.' },
    { max: 45, name: 'Ελαφρά ψεκασμένος', color: '#c27a00', advice: 'Ξέρουν τι τρως, όχι ακόμα τι σκέφτεσαι. Βασιλικός στο περβάζι, άμεσα.' },
    { max: 80, name: 'Βαριά ψεκασμένος', color: '#d4491f', advice: 'Ξέρουν και τι σκέφτεσαι. Διπλή στρώση αλουμινόχαρτο, ξύδι πρωί και βράδυ.' },
    { max: 100, name: 'Είσαι ήδη δικός τους', color: '#c4160c', advice: 'Αυτό το κείμενο δεν το διαβάζεις εσύ, το διαβάζει η κεραία. Πες της ένα γεια.' }
  ];
  function probe(latlng) {
    clearSel();
    var lat = latlng.lat, lng = latlng.lng, cos = Math.cos(lat * RAD);
    var c300 = 0, c1 = 0, c3 = 0, near = [];
    for (var i = 0; i < N; i++) {
      var dy = (P.lat[i] - lat) * 111.32;
      if (dy > 60 || dy < -60) continue;
      var dx = (P.lng[i] - lng) * 111.32 * cos, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 3) { c3++; if (d <= 1) { c1++; if (d <= 0.3) c300++; } }
      if (near.length < 8 || d < near[near.length - 1].d) {
        near.push({ i: i, d: d });
        near.sort(function (a, b) { return a.d - b.d; });
        if (near.length > 8) near.pop();
      }
    }
    var score = Math.round(100 * (1 - Math.exp(-(c300 * 0.45 + (c1 - c300) * 0.12 + (c3 - c1) * 0.012))));
    if (c3 && !score) score = 1;
    var lvl = LEVELS[LEVELS.length - 1];
    for (var k = 0; k < LEVELS.length; k++) if (score <= LEVELS[k].max) { lvl = LEVELS[k]; break; }
    var n0 = near[0];

    probeLayer.clearLayers();
    L.circle(latlng, { radius: 1000, color: '#ffd400', weight: 1.5, dashArray: '6 6', fillColor: '#ffd400', fillOpacity: 0.05, interactive: false }).addTo(probeLayer);
    near.forEach(function (n) {
      if (n.d > 3) return;
      L.polyline([latlng, [P.lat[n.i], P.lng[n.i]]], { color: '#ff3b30', weight: 1.6, opacity: 0.9, interactive: false }).addTo(probeLayer);
    });
    L.marker(latlng, { interactive: false, icon: L.divIcon({ className: 'pin-you', iconSize: [22, 22] }) }).addTo(probeLayer);

    var nearTxt = n0
      ? 'Η πιο κοντινή είναι ' + (P.op[n0.i] < 3 ? 'της <strong>' + esc(P.companies[P.co[n0.i]]) + '</strong>' : 'ραδιοτηλεοπτική ή άλλου κατόχου') + ', στα <strong>' + fmtDist(n0.d) + '</strong> από εδώ.'
      : 'Καμία κεραία σε ακτίνα 60 χιλιομέτρων.';
    var panel = $('#panel');
    panel.innerHTML = '<div class="probe" style="--lvl:' + lvl.color + ';--lvl-ink:' + lvl.color + '">' +
      '<button class="close" type="button" aria-label="Κλείσιμο">×</button>' +
      '<p class="tag">Ψεκόμετρο · ' + lat.toFixed(4) + ', ' + lng.toFixed(4) + '</p>' +
      '<div class="meter"><div class="meter-num">' + score + '<small>/100</small></div><div class="meter-bar"><i></i></div></div>' +
      '<p class="verdict">' + lvl.name + '</p>' +
      '<div class="facts"><div><b>' + nf.format(c300) + '</b><span>στα 300 μ.</span></div><div><b>' + nf.format(c1) + '</b><span>στο 1 χλμ.</span></div><div><b>' + nf.format(c3) + '</b><span>στα 3 χλμ.</span></div></div>' +
      '<p>' + nearTxt + '</p><p class="advice">' + lvl.advice + '</p>' +
      '<div class="card-actions"><button type="button" data-act="share">Στείλ’ το στη θεία</button>' +
      (n0 && n0.d <= 3 ? '<button type="button" class="alt" data-act="near">Φάκελος κοντινότερης</button>' : '') +
      '<a class="alt" href="#prostasia">Πώς σώζομαι</a></div></div>';
    $('.close', panel).addEventListener('click', resetPanel);
    requestAnimationFrame(function () { var b = $('.meter-bar i', panel); if (b) b.style.width = Math.max(score, 2) + '%'; });
    var nb = $('[data-act=near]', panel);
    if (nb) nb.addEventListener('click', function () { select(n0.i); });
    $('[data-act=share]', panel).addEventListener('click', function () {
      var url = location.origin + location.pathname + '?p=' + lat.toFixed(4) + ',' + lng.toFixed(4);
      var text = 'Ψεκόμετρο ' + score + '/100: «' + lvl.name + '». Δες πόσες κεραίες σε περικυκλώνουν εσένα:';
      if (navigator.share) {
        navigator.share({ title: 'ΨΕΚΟΡΑΝΤΑΡ', text: text, url: url }).catch(function () {});
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(text + ' ' + url).then(function () { toast('Αντιγράφηκε. Στείλ’ το στη θεία στο Viber.'); });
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
  var MUNI = [];   // {name, n, bounds, key, key2, rank}

  function muniCard(m) {
    clearSel(); probeLayer.clearLayers();
    map.fitBounds(m.bounds, { maxZoom: 14, padding: [30, 30] });
    var total = MUNI.length, worst = m.rank <= total * 0.15, best = m.rank > total * 0.85;
    var panel = $('#panel');
    panel.innerHTML = '<div class="dossier"><button class="close" type="button" aria-label="Κλείσιμο">×</button>' +
      '<p class="tag">Φάκελος δήμου</p><h2>' + esc(m.name) + '</h2>' +
      '<div class="facts"><div><b>' + nf.format(m.n) + '</b><span>κεραίες</span></div><div><b>' + m.rank + 'ος</b><span>από ' + total + ' δήμους</span></div><div><b>' + (worst ? 'ΚΟΚΚΙΝΟ' : best ? 'ΗΡΕΜΙΑ' : 'ΥΠΟΠΤΟ') + '</b><span>καθεστώς</span></div></div>' +
      '<p class="advice">' + (worst ? 'Συλλυπητήρια. Εδώ το αλουμινόχαρτο πουλιέται με το μέτρο.' : best ? 'Από τα τελευταία καταφύγια. Μην το διαδώσεις.' : 'Ούτε καθαρός ούτε χαμένος. Πάτα πάνω στο σπίτι σου για ακριβές Ψεκόμετρο.') + '</p></div>';
    $('.close', panel).addEventListener('click', resetPanel);
    reveal();
  }

  function initSearch() {
    var q = $('#q'), box = $('#suggest'), cur = -1, found = [];
    function render() {
      box.innerHTML = found.map(function (m, k) {
        return '<li role="option" data-k="' + k + '"' + (k === cur ? ' class="on"' : '') + '><span>' + esc(m.name) + '</span><small>' + nf.format(m.n) + ' κεραίες</small></li>';
      }).join('');
      box.hidden = !found.length;
    }
    function go(m) { q.value = m.name; found = []; render(); q.blur(); muniCard(m); }
    q.addEventListener('input', function () {
      var s = norm(q.value), s2 = latin(s);
      cur = -1;
      found = s.length < 2 ? [] : MUNI.filter(function (m) { return m.key.indexOf(s) >= 0 || m.key2.indexOf(s2) >= 0; })
        .sort(function (a, b) { return (a.key.indexOf(s) === 0 ? 0 : 1) - (b.key.indexOf(s) === 0 ? 0 : 1) || b.n - a.n; }).slice(0, 8);
      render();
    });
    q.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!found.length) return;
        cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length;
        render(); e.preventDefault();
      } else if (e.key === 'Enter' && found.length) {
        go(found[Math.max(cur, 0)]);
      } else if (e.key === 'Escape') { found = []; render(); }
    });
    box.addEventListener('mousedown', function (e) {
      var li = e.target.closest('li');
      if (li) { e.preventDefault(); go(found[+li.dataset.k]); }
    });
    q.addEventListener('blur', function () { setTimeout(function () { box.hidden = true; }, 150); });

    $('#locate').addEventListener('click', function () {
      if (!navigator.geolocation) { toast('Η συσκευή σου δεν δίνει τοποθεσία. Ύποπτο, αλλά μάλλον καλό.'); return; }
      toast('Σε εντοπίζουμε… (αυτοί σε έχουν εντοπίσει ήδη)');
      navigator.geolocation.getCurrentPosition(function (pos) {
        var ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
        map.setView(ll, 15);
        probe(ll);
      }, function () {
        toast('Δεν έδωσες τοποθεσία. Σωστός, μην εμπιστεύεσαι κανέναν. Πάτα στον χάρτη με το χέρι.');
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
      showZones = e.target.checked;
      $('#legend').hidden = !showZones;
      draw();
    });
  }

  function countUp(el, to) {
    var t0 = performance.now(), dur = 1400;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = nf.format(to); return; }
    (function step(t) {
      var u = Math.min(1, (t - t0) / dur);
      el.textContent = nf.format(Math.round(to * (1 - Math.pow(1 - u, 3))));
      if (u < 1) requestAnimationFrame(step);
    })(t0);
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
      var a = agg[p[5]] || (agg[p[5]] = { n: 0, lats: [], lngs: [] });
      a.n++; a.lats.push(lat); a.lngs.push(lng);
    }
    // όρια δήμου χωρίς τις ακραίες (λάθος δηλωμένες) θέσεις
    function span(arr) {
      arr.sort(function (x, y) { return x - y; });
      var cut = arr.length >= 20 ? Math.floor(arr.length * 0.03) : 0;
      return [arr[cut], arr[arr.length - 1 - cut]];
    }
    Object.keys(agg).forEach(function (k) {
      var a = agg[k], la = span(a.lats), lo = span(a.lngs), name = P.munis[k], key = norm(name);
      MUNI.push({ name: name, n: a.n, key: key, key2: latin(key), rank: 0,
        bounds: [[la[0] - 0.01, lo[0] - 0.01], [la[1] + 0.01, lo[1] + 0.01]] });
    });

    initLists(); initChips(); initSearch();
    countUp($('#count'), N);
    var d = (data.updated || '').split('-');
    if (d.length === 3) $('#updated').textContent = d[2] + '/' + d[1] + '/' + d[0];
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
    .catch(function () { $('#loading').textContent = 'Μας έκοψαν το σήμα. Ξαναφόρτωσε τη σελίδα'; });
})();
