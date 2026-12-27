/* سوق المواشي — تطبيق الويب
   وضعين: قاعدة بيانات مشتركة (Firestore) لو الإعدادات موجودة في config.js،
   أو تخزين محلي على الجهاز لو الإعدادات فاضية. */
(function () {
  'use strict';

  var TYPES = [
    { id: 'bakari', label: 'بقري',   emoji: '🐄', g1: '#eef4ec', g2: '#dbe8db' },
    { id: 'gamusi', label: 'جاموسي', emoji: '🐃', g1: '#eaeef3', g2: '#d6dfe8' },
    { id: 'ghanam', label: 'غنم',    emoji: '🐑', g1: '#f7f3e8', g2: '#ebe2cc' },
    { id: 'maaez',  label: 'ماعز',   emoji: '🐐', g1: '#f5f1ea', g2: '#e6ddcf' },
    { id: 'hmar',   label: 'حمار',   emoji: '🫏', g1: '#f2efe9', g2: '#e0d9cd' },
    { id: 'hsan',   label: 'حصان',   emoji: '🐎', g1: '#f4eee7', g2: '#e5d8c8' }
  ];

  var AREAS = ['القاهرة','الجيزة','القليوبية','الشرقية','الدقهلية','المنوفية','الغربية','كفر الشيخ','البحيرة','الإسكندرية','دمياط','بورسعيد','الإسماعيلية','السويس','الفيوم','بني سويف','المنيا','أسيوط','سوهاج','قنا','الأقصر','أسوان','البحر الأحمر','الوادي الجديد','مطروح','شمال سيناء','جنوب سيناء'];

  var PRICE_BANDS = [
    { id: 'p1', label: 'أقل من 10,000', min: 0, max: 10000 },
    { id: 'p2', label: 'من 10 لـ 30 ألف', min: 10000, max: 30000 },
    { id: 'p3', label: 'من 30 لـ 60 ألف', min: 30000, max: 60000 },
    { id: 'p4', label: 'من 60 لـ 100 ألف', min: 60000, max: 100000 },
    { id: 'p5', label: 'أكتر من 100 ألف', min: 100000, max: 0 }
  ];

  var K = { ads: 'sooq.ads.v2', mine: 'sooq.mine.v2', admin: 'sooq.admin.v1', banner: 'sooq.banner.v2' };
  var PAGE_SIZE = 15;
  var EXPIRY_DAYS = 30;
  var IS_DEMO = /[?&]demo=1/.test(location.search);
  var CFG = window.SOOQ_CONFIG || {};
  var FB = { on: false, db: null, uid: null, mod: null, error: null, approved: {}, mine: {}, pending: {}, reports: {} };
  var ADS = [];
  var booting = true;

  var state = { type: 'all', area: 'all', q: '', sort: 'new', min: 0, max: 0, page: 1, route: { name: 'market' } };

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function typeOf(id) {
    for (var i = 0; i < TYPES.length; i++) if (TYPES[i].id === id) return TYPES[i];
    return TYPES[0];
  }
  function money(n) { return Number(n || 0).toLocaleString('en-US'); }
  function rel(ts) {
    var d = Math.max(0, Date.now() - ts), m = 60000, h = 3600000, day = 86400000;
    if (d < 5 * m) return 'دلوقتي';
    if (d < h) return 'منذ ' + Math.round(d / m) + ' دقيقة';
    if (d < day) return 'منذ ' + Math.round(d / h) + ' ساعة';
    if (d < 2 * day) return 'امبارح';
    if (d < 30 * day) return 'منذ ' + Math.round(d / day) + ' يوم';
    return 'منذ ' + Math.round(d / (30 * day)) + ' شهر';
  }
  function norm(s) {
    return String(s || '')
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .toLowerCase().trim();
  }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2400);
  }
  function store(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { toast('مساحة التخزين على الجهاز امتلأت'); return false; }
  }
  function read(key, dflt) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : dflt; }
    catch (e) { return dflt; }
  }

  /* ---------- local data ---------- */
  var DAY = 86400000, HR = 3600000;

  function seedAds() {
    var now = Date.now();
    return [
      { id: 's1', type: 'bakari', title: 'بقرة حلوب فريزيان', price: 92000, age: '3 سنين', weight: 480, area: 'البحيرة', name: 'محمد عبد العال', phone: '01001234567', notes: 'بقرة حلوب بتدي ٢٥ كيلو لبن في اليوم. معمولها كل التحصينات، ومفيش أي عيب. البيع بسبب السفر.', pinned: true, status: 'approved', ownerUid: 'demo', demo: true, reports: 0, createdAt: now - 3 * HR, photos: ['cow1.jpg'] },
      { id: 's2', type: 'gamusi', title: 'جاموسة عشار قرب ولادة', price: 68000, age: '4 سنين', weight: 520, area: 'الشرقية', name: 'سيد أبو زيد', phone: '01112345678', notes: 'جاموسة عشار في الشهر التامن، أصل بلدي ومرباية في البيت. السعر قابل للتفاوض للجادين.', pinned: true, status: 'approved', ownerUid: 'demo', demo: true, reports: 0, createdAt: now - 6 * HR, photos: ['buffalo1.jpg'] },
      { id: 's3', type: 'ghanam', title: 'خروف نعيمي للذبح', price: 8500, age: 'سنة', weight: 55, area: 'المنوفية', name: 'أحمد الشافعي', phone: '01223456789', notes: 'خرفان نعيمي وزن ٥٠–٦٠ كيلو، العدد ١٥ راس. سعر الراس ٨٥٠٠، والجملة عليها خصم.', pinned: false, status: 'approved', ownerUid: 'demo', demo: true, reports: 0, createdAt: now - 9 * HR, photos: ['sheep1.jpg'] },
      { id: 's4', type: 'bakari', title: 'عجل تسمين بلدي', price: 34000, age: '8 شهور', weight: 220, area: 'الدقهلية', name: 'مصطفى النجار', phone: '01098765432', notes: 'عجل تسمين بلدي، ياكل علف وبرسيم، حالته ممتازة. موجود في سوق المنصورة.', pinned: false, status: 'approved', ownerUid: 'demo', demo: true, reports: 0, createdAt: now - 20 * HR, photos: ['calf1.jpg'] },
      { id: 's5', type: 'maaez', title: 'تيس بلدي كبير', price: 5200, age: 'سنتين', weight: 45, area: 'أسيوط', name: 'جمال هريدي', phone: '01278945612', notes: 'تيس بلدي قوي، ممتاز للتربية. في تيسين تانيين لو عايز.', pinned: false, status: 'approved', ownerUid: 'demo', demo: true, reports: 0, createdAt: now - 1.2 * DAY, photos: ['goat1.jpg'] },
      { id: 's6', type: 'hmar', title: 'حمار شغل قوي', price: 16000, age: '5 سنين', weight: 180, area: 'المنيا', name: 'عم رجب', phone: '01065478912', notes: 'حمار شغل بيشتغل في الأرض والكارو، مطيع ومش بيعض. مفيش أي مرض.', pinned: false, status: 'approved', ownerUid: 'demo', demo: true, reports: 0, createdAt: now - 1.5 * DAY, photos: ['donkey1.jpg'] },
      { id: 's7', type: 'hsan', title: 'حصان عربي أصيل', price: 65000, age: '4 سنين', weight: 400, area: 'الجيزة', name: 'كريم فهمي', phone: '01145678912', notes: 'حصان عربي مدرب، بيتمشي تحت السرج، وهادي مع الناس. أوراقه سليمة.', pinned: false, status: 'approved', ownerUid: 'demo', demo: true, reports: 0, createdAt: now - 2 * DAY, photos: ['horse1.jpg'] },
      { id: 's8', type: 'gamusi', title: 'جاموس صغير للتربية', price: 21000, age: '7 شهور', weight: 150, area: 'كفر الشيخ', name: 'عبد الله صابر', phone: '01011223344', notes: 'جاموس صغير سليم، ياكل علف، مناسب للتربية أو التسمين.', pinned: false, status: 'approved', ownerUid: 'demo', demo: true, reports: 0, createdAt: now - 2.4 * DAY, photos: ['buffalo2.jpg'] },
      { id: 's9', type: 'ghanam', title: 'أغنام برقي ٢٠ راس', price: 175000, age: 'مختلف', weight: 50, area: 'مطروح', name: 'سالم العشيبي', phone: '01299887766', notes: '٢٠ راس أغنام برقي، الوزن من ٤٥ لـ٦٠ كيلو. البيع جملة فقط.', pinned: false, status: 'approved', ownerUid: 'demo', demo: true, reports: 0, createdAt: now - 3 * DAY, photos: ['sheep2.jpg'] },
      { id: 's10', type: 'bakari', title: 'بقرة بلدي حامل', price: 55000, age: '5 سنين', weight: 400, area: 'سوهاج', name: 'حسن أبو ستيت', phone: '01122334455', notes: 'بقرة بلدي حامل في الشهر السادس، بتدي لبن. البيع لظروف.', pinned: false, status: 'approved', ownerUid: 'demo', demo: true, reports: 0, createdAt: now - 3.6 * DAY, photos: ['cow2.jpg'] }
    ];
  }

  function localAll() {
    var ads = read(K.ads, null);
    if (!ads || (IS_DEMO && !ads.length)) { ads = IS_DEMO ? seedAds() : []; store(K.ads, ads); }
    return ads;
  }
  function saveLocal(ads) { return store(K.ads, ads); }
  function myLocalIds() { return read(K.mine, []); }

  /* ---------- identity ---------- */
  function myUid() { return FB.on ? FB.uid : 'local'; }
  function isMine(ad) {
    if (FB.on) return ad.ownerUid === FB.uid;
    return myLocalIds().indexOf(ad.id) !== -1;
  }
  function reportCount(ad) {
    return FB.on ? (FB.reports[ad.id] || 0) : (ad.reports || 0);
  }
  function isAdmin() {
    if (FB.on) return !!(CFG.adminUid && FB.uid === CFG.adminUid);
    return !!read(K.admin, false);
  }

  /* ---------- data api (local + cloud) ---------- */
  async function dataCreate(ad) {
    if (!FB.on) {
      var a = localAll(); a.unshift(ad);
      if (!saveLocal(a)) throw new Error('storage');
      store(K.mine, myLocalIds().concat([ad.id]));
      return ad;
    }
    var m = FB.mod;
    await m.setDoc(m.doc(FB.db, 'ads', ad.id), ad);
    return ad;
  }

  async function dataUpdate(id, patch) {
    if (!FB.on) {
      var a = localAll();
      for (var i = 0; i < a.length; i++) if (a[i].id === id) { Object.assign(a[i], patch); }
      saveLocal(a);
      return;
    }
    var m = FB.mod;
    await m.updateDoc(m.doc(FB.db, 'ads', id), patch);
  }

  async function dataDelete(id) {
    if (!FB.on) {
      saveLocal(localAll().filter(function (x) { return x.id !== id; }));
      store(K.mine, myLocalIds().filter(function (x) { return x !== id; }));
      return;
    }
    var m = FB.mod;
    await m.deleteDoc(m.doc(FB.db, 'ads', id));
  }

  async function dataReport(id) {
    if (!FB.on) {
      var a = localAll();
      for (var i = 0; i < a.length; i++) if (a[i].id === id) { a[i].reports = (a[i].reports || 0) + 1; }
      saveLocal(a);
      return;
    }
    var m = FB.mod;
    await m.addDoc(m.collection(FB.db, 'reports'), { adId: id, uid: FB.uid, createdAt: Date.now() });
  }

  function refreshAds() {
    if (!FB.on) { ADS = localAll(); return; }
    var map = {};
    [FB.approved, FB.mine, FB.pending].forEach(function (src) {
      Object.keys(src).forEach(function (k) { map[k] = src[k]; });
    });
    ADS = Object.keys(map).map(function (k) { return map[k]; });
  }

  function subscribe() {
    if (!FB.on) return;
    var m = FB.mod, db = FB.db;
    function take(target) {
      return function (snap) {
        var next = {};
        snap.forEach(function (d) { var v = d.data(); v.id = d.id; next[d.id] = v; });
        FB[target] = next;
        refreshAds();
        render();
      };
    }
    m.onSnapshot(m.query(m.collection(db, 'ads'), m.where('status', '==', 'approved'), m.limit(300)), take('approved'), cloudFail);
    m.onSnapshot(m.query(m.collection(db, 'ads'), m.where('ownerUid', '==', FB.uid), m.limit(100)), take('mine'), cloudFail);
    if (CFG.adminUid && FB.uid === CFG.adminUid) {
      m.onSnapshot(m.query(m.collection(db, 'ads'), m.where('status', '==', 'pending'), m.limit(100)), take('pending'), cloudFail);
      m.onSnapshot(m.query(m.collection(db, 'reports'), m.limit(300)), function (snap) {
        var map = {};
        snap.forEach(function (d) { var v = d.data(); if (v && v.adId) map[v.adId] = (map[v.adId] || 0) + 1; });
        FB.reports = map;
        render();
      }, cloudFail);
    }
  }

  function cloudFail(err) {
    FB.error = (err && err.message) || 'خطأ في الاتصال';
    toast('مش قادر أوصل للسوق دلوقتي');
    render();
  }

  /* ---------- filtering ---------- */
  function visibleAds() {
    return ADS.filter(function (a) {
      if (!a || !a.status) return false;
      if (a.status === 'approved') return true;
      if (isMine(a)) return true;
      if (isAdmin()) return true;
      return false;
    });
  }

  function filtered() {
    var cutoff = Date.now() - EXPIRY_DAYS * 86400000;
    var ads = visibleAds().filter(function (a) {
      if (a.status !== 'approved') return false;
      if (a.createdAt < cutoff) return false;
      if (state.type !== 'all' && a.type !== state.type) return false;
      if (state.area !== 'all' && a.area !== state.area) return false;
      if (state.min && a.price < state.min) return false;
      if (state.max && a.price > state.max) return false;
      if (state.q) {
        var hay = norm([a.title, a.notes, a.area, typeOf(a.type).label, a.name].join(' '));
        if (hay.indexOf(norm(state.q)) === -1) return false;
      }
      return true;
    });
    ads.sort(function (a, b) {
      if (!!b.pinned !== !!a.pinned) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (state.sort === 'cheap') return a.price - b.price;
      if (state.sort === 'exp') return b.price - a.price;
      return b.createdAt - a.createdAt;
    });
    return ads;
  }

  function priceLabel() {
    if (!state.min && !state.max) return 'أي سعر';
    if (state.min && !state.max) return 'أكتر من ' + money(state.min);
    if (!state.min && state.max) return 'أقل من ' + money(state.max);
    return 'من ' + money(state.min) + ' لـ ' + money(state.max);
  }
  function sortLabel() {
    return state.sort === 'cheap' ? 'الأرخص' : state.sort === 'exp' ? 'الأغلى' : 'الأحدث';
  }

  /* ---------- views ---------- */
  function cardHTML(ad) {
    var t = typeOf(ad.type);
    return '' +
      '<a class="card" href="#/ad/' + ad.id + '">' +
        '<div class="thumb" style="background:linear-gradient(135deg,' + t.g1 + ',' + t.g2 + ')">' +
          (ad.photos && ad.photos.length ? '<img src="' + ad.photos[0] + '" alt="" loading="lazy">' : '<span class="emoji">' + t.emoji + '</span>') +
          '<span class="badge">' + t.label + '</span>' +
          (ad.pinned ? '<span class="pin">📌 مثبت</span>' : '') +
        '</div>' +
        '<div class="card-body">' +
          '<h3 class="card-title">' + esc(ad.title) + '</h3>' +
          '<div class="price">' + money(ad.price) + ' <small>ج.م</small></div>' +
          '<div class="meta">' +
            (ad.weight ? '<span>' + esc(ad.weight) + ' كجم</span>' : '') +
            (ad.age ? '<span>' + esc(ad.age) + '</span>' : '') +
            '<span>' + esc(ad.area) + '</span>' +
          '</div>' +
          '<div class="card-foot"><span>' + rel(ad.createdAt) + '</span>' +
            '<span class="call-mini">📞 اتصل</span>' +
          '</div>' +
        '</div>' +
      '</a>';
  }

  function gridHTML(ads) {
    if (!ads.length) {
      return '<div class="empty"><div class="big">🔍</div><h3>مفيش إعلانات بالوصف ده</h3><p>جرّب تغيّر النوع أو المنطقة أو السعر، أو انشر إعلانك انت.</p><a class="btn" href="#/new" style="width:auto;padding:12px 22px">أضف إعلان</a></div>';
    }
    return '<div class="grid">' + ads.map(cardHTML).join('') + '</div>' +
      '<div class="count-line">' + ads.length + ' إعلان</div>';
  }

  function resultsHTML() {
    var list = filtered();
    var shown = list.slice(0, state.page * PAGE_SIZE);
    var html = gridHTML(shown);
    if (list.length > shown.length) {
      html += '<div style="padding:6px 16px 10px"><button class="btn ghost" id="loadMore">شوف إعلانات أكتر (' + (list.length - shown.length) + ')</button></div>';
    }
    return html;
  }

  function statusBanner() {
    if (booting) return '<div class="demo-note"><div>بيفتح السوق…</div></div>';
    if (FB.on) {
      return FB.error
        ? '<div class="demo-note bad"><div><b>مشكلة في الاتصال.</b> الإعلانات مش بتتحدّث دلوقتي. جرّب تحدّث الصفحة.</div></div>'
        : '';
    }
    if (CFG.firebase && CFG.firebase.projectId) {
      return '<div class="demo-note bad"><div><b>مفيش اتصال بقاعدة البيانات.</b> التطبيق شغال على التخزين المحلي لحد ما الاتصال يرجع.</div></div>';
    }
    if (read(K.banner, true)) {
      return '<div class="demo-note"><div><b>نسخة تجريبية.</b> الإعلانات اللي تحت أمثلة للعرض، وأي إعلان تنشره بيتحفظ على الجهاز ده بس لحد ما نوصّل قاعدة البيانات.</div><button id="closeBanner">×</button></div>';
    }
    return '';
  }

  function marketView() {
    return '' +
      '<header class="topbar">' +
        '<div class="brand">' +
          '<div class="brand-mark">🐄</div>' +
          '<div class="brand-txt"><h1>سوق المواشي</h1><p>بيع واشتري من غير وسيط</p></div>' +
        '</div>' +
      '</header>' +
      '<div class="filterbar">' +
        '<div class="search"><input id="q" type="search" placeholder="دوّر على نوع أو منطقة…" value="' + esc(state.q) + '"><span class="ico">🔍</span></div>' +
        '<div class="filters">' +
          '<button class="chip ' + (state.type === 'all' ? 'on' : '') + '" data-type="all">الكل</button>' +
          TYPES.map(function (t) {
            return '<button class="chip ' + (state.type === t.id ? 'on' : '') + '" data-type="' + t.id + '">' + t.emoji + ' ' + t.label + '</button>';
          }).join('') +
        '</div>' +
      '</div>' +
      '<div class="pillbar"><div class="pill-row">' +
        '<button class="pill ' + (state.area !== 'all' ? 'on' : '') + '" data-sheet="area">📍 ' + (state.area === 'all' ? 'كل المناطق' : esc(state.area)) + ' ▾</button>' +
        '<button class="pill ' + ((state.min || state.max) ? 'on' : '') + '" data-sheet="price">💰 ' + priceLabel() + ' ▾</button>' +
        '<button class="pill ' + (state.sort !== 'new' ? 'on' : '') + '" data-sheet="sort">⇅ ' + sortLabel() + ' ▾</button>' +
        ((state.type !== 'all' || state.area !== 'all' || state.min || state.max || state.q) ? '<button class="pill clear" id="clearFilters">✕ مسح</button>' : '') +
      '</div></div>' +
      statusBanner() +
      '<div id="results">' + resultsHTML() + '</div>';
  }

  function detailView(id) {
    var ad = null;
    for (var i = 0; i < ADS.length; i++) if (ADS[i].id === id) ad = ADS[i];
    if (!ad) return '<div class="empty"><div class="big">🤷</div><h3>الإعلان مش موجود</h3><p>يمكن صاحبه شاله.</p><a class="btn" href="#/">ارجع للسوق</a></div>';
    var t = typeOf(ad.type);
    var bg = 'linear-gradient(135deg,' + t.g1 + ',' + t.g2 + ')';
    var wa = 'https://wa.me/2' + String(ad.phone || '').replace(/\D/g, '');
    var pics = (ad.photos && ad.photos.length) ? ad.photos : [];
    var mine = isMine(ad);
    var admin = isAdmin();
    return '' +
      '<div class="hero' + (pics.length > 1 ? ' multi' : '') + '" style="background:' + bg + '">' +
        (pics.length
          ? '<div class="gallery">' + pics.map(function (p) { return '<div class="gitem"><img src="' + p + '" alt=""></div>'; }).join('') + '</div>'
          : '<span class="emoji">' + t.emoji + '</span>') +
        '<button class="back" id="back">→</button>' +
      '</div>' +
      '<div class="detail-body">' +
        (ad.demo ? '<div class="pin-tag">إعلان تجريبي للعرض</div>' : '') +
        (ad.status !== 'approved' ? '<div class="pin-tag warn">⏳ قيد المراجعة — مش ظاهر للناس لسه</div>' : (ad.pinned ? '<div class="pin-tag">📌 إعلان مثبت</div>' : '')) +
        '<h2>' + esc(ad.title) + '</h2>' +
        '<div class="crumb">' + t.label + ' · ' + esc(ad.area) + ' · ' + rel(ad.createdAt) + '</div>' +
        '<div class="detail-price">' + money(ad.price) + ' <small>جنيه</small></div>' +
        '<div class="specs">' +
          '<div class="spec"><b>النوع</b><span>' + t.label + '</span></div>' +
          '<div class="spec"><b>المنطقة</b><span>' + esc(ad.area) + '</span></div>' +
          (ad.age ? '<div class="spec"><b>العمر</b><span>' + esc(ad.age) + '</span></div>' : '') +
          (ad.weight ? '<div class="spec"><b>الوزن</b><span>' + esc(ad.weight) + ' كجم</span></div>' : '') +
        '</div>' +
        (ad.notes ? '<div class="section-label">تفاصيل</div><div class="note-box">' + esc(ad.notes) + '</div>' : '') +
        '<div class="section-label">البائع</div>' +
        '<div class="seller">' +
          '<div class="avatar">' + esc((ad.name || 'ب').trim().charAt(0)) + '</div>' +
          '<div class="who"><b>' + esc(ad.name || 'بائع') + '</b><span>' + esc(ad.area) + '</span></div>' +
        '</div>' +
        '<div class="actions">' +
          '<a class="btn" href="tel:' + esc(ad.phone) + '">📞 اتصل</a>' +
          '<a class="btn ghost" href="' + wa + '" target="_blank" rel="noopener">واتساب</a>' +
        '</div>' +
        '<div class="tip">🛡️ اتفقوا في مكان عام، واتأكد من الحيوان بنفسك قبل ما تدفع. متحوّلش عربون قبل المشاهدة.</div>' +
        '<div class="tip">🗓️ الإعلان بيقف لوحده بعد ' + EXPIRY_DAYS + ' يوم' + (ad.createdAt ? ' (باقي ' + Math.max(1, EXPIRY_DAYS - Math.floor((Date.now() - ad.createdAt) / 86400000)) + ' يوم)' : '') + '، وصاحبه يقدر يحذفه في أي وقت من «إعلاناتي».</div>' +
        '<div class="tip">📵 رقم الموبايل بيظهر جوه الإعلان عشان المشتري يكلم البائع، ومش بيتباع لأي حد.</div>' +
        (!mine ? '<button class="report" id="reportBtn" data-id="' + ad.id + '">🚩 بلّغ عن الإعلان</button>' : '') +
        ((admin || mine)
          ? '<div class="section-label">إدارة الإعلان</div><div style="display:flex;gap:8px;flex-wrap:wrap">' +
              (admin && ad.status === 'pending' ? '<button class="btn small" id="approveBtn" data-id="' + ad.id + '">✅ موافقة</button><button class="btn ghost small" id="rejectBtn" data-id="' + ad.id + '" style="color:#b42318">رفض</button>' : '') +
              (admin ? '<button class="btn ghost small" id="pinBtn" data-id="' + ad.id + '">' + (ad.pinned ? 'إلغاء التثبيت' : '📌 ثبّت الإعلان') + '</button>' : '') +
              '<button class="btn ghost small" id="delBtn" data-id="' + ad.id + '" style="color:#b42318">حذف</button>' +
            '</div>'
          : '') +
      '</div>';
  }

  function newView() {
    return '' +
      '<div class="page">' +
        '<h2>أضف إعلانك</h2>' +
        '<p class="sub">صور واضحة + بيانات الحيوان + رقمك. المشتري هيكلمك على طول.</p>' +
        '<div class="field"><label>صور الحيوان <span class="hint">مطلوبة · صورتين بالكتير</span></label>' +
          '<div class="photos" id="photos"></div>' +
          '<input id="file" type="file" accept="image/*" multiple hidden>' +
          '<div class="hint2">صوّر الحيوان في النور، وصورة من الجنب وصورة للوش.</div>' +
        '</div>' +
        '<div class="field"><label>النوع</label><div class="type-grid" id="types">' +
          TYPES.map(function (t, i) { return '<button class="type-btn' + (i === 0 ? ' on' : '') + '" data-type="' + t.id + '"><span class="e">' + t.emoji + '</span>' + t.label + '</button>'; }).join('') +
        '</div></div>' +
        '<div class="field"><label>عنوان الإعلان</label><input id="f-title" placeholder="مثال: بقرة حلوب فريزيان"></div>' +
        '<div class="field"><label>السعر <span class="hint">بالجنيه</span></label><input id="f-price" type="number" inputmode="numeric" placeholder="92000"></div>' +
        '<div style="display:flex;gap:10px">' +
          '<div class="field" style="flex:1"><label>العمر</label><input id="f-age" placeholder="3 سنين"></div>' +
          '<div class="field" style="flex:1"><label>الوزن <span class="hint">كجم</span></label><input id="f-weight" type="number" inputmode="numeric" placeholder="480"></div>' +
        '</div>' +
        '<div class="field"><label>المنطقة</label><div class="select"><select id="f-area">' +
          AREAS.map(function (a) { return '<option value="' + esc(a) + '">' + esc(a) + '</option>'; }).join('') +
        '</select></div></div>' +
        '<div class="field"><label>رقم الموبايل</label><input id="f-phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx"></div>' +
        '<div class="field"><label>اسمك</label><input id="f-name" placeholder="اسمك اللي هيظهر للمشتري"></div>' +
        '<div class="field"><label>تفاصيل <span class="hint">اختياري</span></label><textarea id="f-notes" placeholder="حالة الحيوان، التحصينات، سبب البيع…"></textarea></div>' +
        '<div class="err" id="err"></div>' +
        '<button class="btn" id="submitAd">انشر الإعلان</button>' +
        '<div class="hint2" style="margin-top:10px;text-align:center">الإعلان بيتراجع قبل ما يظهر للناس، عشان السوق يفضل نضيف.</div>' +
        '<div class="upsell">' +
          '<h3>📌 خلّي إعلانك فوق</h3>' +
          '<p>الإعلان المثبت يظهر أول السوق لمدة أسبوع كامل — 50 جنيه.</p>' +
          '<button class="btn" disabled>التثبيت هيتفتح قريب</button>' +
        '</div>' +
      '</div>';
  }

  function successView(ad) {
    var pending = ad && ad.status === 'pending';
    return '' +
      '<div class="page" style="text-align:center;padding-top:40px">' +
        '<div style="font-size:56px">' + (pending ? '📥' : '✅') + '</div>' +
        '<h2>' + (pending ? 'إعلانك وصل' : 'إعلانك اتنشر') + '</h2>' +
        '<p class="sub">' + (pending ? 'هيظهر في السوق بعد المراجعة. هتلاقيه في «إعلاناتي» مكتوب عليه قيد المراجعة.' : 'أي حد يفتح السوق على الجهاز ده هيشوفه.') + '</p>' +
        '<a class="btn" href="#/ad/' + ad.id + '">شوف إعلانك</a>' +
        '<div style="height:10px"></div>' +
        '<a class="btn ghost" href="#/new">أضف إعلان تاني</a>' +
        '<div class="upsell">' +
          '<h3>📌 خلّي إعلانك فوق</h3>' +
          '<p>الإعلان المثبت يظهر أول السوق لمدة أسبوع كامل — 50 جنيه.</p>' +
          '<button class="btn" disabled>التثبيت هيتفتح قريب</button>' +
        '</div>' +
      '</div>';
  }

  function mineCard(ad, admin) {
    var t = typeOf(ad.type);
    var pending = ad.status !== 'approved';
    return '<div class="mine-card">' +
      '<div class="mine-thumb" style="background:linear-gradient(135deg,' + t.g1 + ',' + t.g2 + ')">' +
        (ad.photos && ad.photos.length ? '<img src="' + ad.photos[0] + '" alt="">' : t.emoji) +
      '</div>' +
      '<div class="mine-info"><b>' + esc(ad.title) + '</b><span>' + money(ad.price) + ' ج.م · ' + esc(ad.area) + ' · ' + rel(ad.createdAt) + '</span>' +
        (pending ? '<em class="pend">قيد المراجعة</em>' : '') +
      '</div>' +
      '<div class="mine-actions">' +
        (admin && pending ? '<button class="icon-btn ok" data-approve="' + ad.id + '" title="موافقة">✓</button>' : '') +
        (admin && pending ? '<button class="icon-btn" data-reject="' + ad.id + '" title="رفض">✕</button>' : '') +
        (admin && !pending ? '<button class="icon-btn ' + (ad.pinned ? 'pinned' : '') + '" data-pin="' + ad.id + '" title="تثبيت">📌</button>' : '') +
        '<button class="icon-btn" data-del="' + ad.id + '" title="حذف">🗑️</button>' +
      '</div>' +
    '</div>';
  }

  function mineView() {
    var mine = ADS.filter(isMine).sort(function (a, b) { return b.createdAt - a.createdAt; });
    var admin = isAdmin();
    var pendingAll = admin ? ADS.filter(function (a) { return a.status === 'pending' && !isMine(a); }) : [];
    var html = '<div class="page"><h2>إعلاناتي</h2><p class="sub">' + (mine.length ? mine.length + ' إعلان' : 'لسه مفيش إعلانات') + '</p>';
    if (!mine.length) {
      html += '<div class="empty"><div class="big">📋</div><h3>مفيش إعلانات لسه</h3><p>أول إعلان بيتنشر في دقيقة.</p><a class="btn" href="#/new" style="width:auto;padding:12px 22px">أضف إعلان</a></div>';
    } else {
      html += mine.map(function (ad) { return mineCard(ad, admin); }).join('');
    }
    var reported = admin ? ADS.filter(function (a) { return reportCount(a) > 0; }) : [];
    if (admin && reported.length) {
      html += '<div class="section-label">عليها بلاغات (' + reported.length + ')</div>' + reported.map(function (ad) {
        return '<div class="mine-card"><div class="mine-thumb" style="background:#fdecea;font-size:20px">🚩</div>' +
          '<div class="mine-info"><b>' + esc(ad.title) + '</b><span>' + esc(ad.area) + ' · ' + reportCount(ad) + ' بلاغ</span></div>' +
          '<div class="mine-actions"><button class="icon-btn" data-del="' + ad.id + '" title="حذف">🗑️</button></div></div>';
      }).join('');
    }
    if (admin && pendingAll.length) {
      html += '<div class="section-label">مستنية موافقتك (' + pendingAll.length + ')</div>' + pendingAll.map(function (ad) { return mineCard(ad, admin); }).join('');
    }
    if (admin) {
      html += '<div class="admin-box"><span>وضع الإدارة شغال.' + (FB.on && FB.uid ? '<br>معرّفك: <code style="font-size:11px;word-break:break-all">' + esc(FB.uid) + '</code>' : '') + '</span><button class="btn ghost small" id="exitAdmin">خروج</button></div>';
    }
    html += '</div>';
    return html;
  }

  /* ---------- bottom sheet ---------- */
  function openSheet(kind) {
    var title = kind === 'area' ? 'المنطقة' : kind === 'price' ? 'السعر' : 'الترتيب';
    var body = '';
    if (kind === 'area') {
      body = '<div class="opt-list">' +
        '<button class="opt ' + (state.area === 'all' ? 'on' : '') + '" data-area="all">كل المناطق</button>' +
        AREAS.map(function (a) { return '<button class="opt ' + (state.area === a ? 'on' : '') + '" data-area="' + esc(a) + '">' + esc(a) + '</button>'; }).join('') +
      '</div>';
    } else if (kind === 'price') {
      body = '<div class="opt-list">' +
        '<button class="opt ' + ((!state.min && !state.max) ? 'on' : '') + '" data-band="all">أي سعر</button>' +
        PRICE_BANDS.map(function (b) {
          var on = state.min === b.min && state.max === b.max;
          return '<button class="opt ' + (on ? 'on' : '') + '" data-band="' + b.id + '">' + b.label + '</button>';
        }).join('') +
      '</div>' +
      '<div class="range">' +
        '<div><label>من</label><input id="pmin" type="number" inputmode="numeric" placeholder="0" value="' + (state.min || '') + '"></div>' +
        '<div><label>لـ</label><input id="pmax" type="number" inputmode="numeric" placeholder="من غير حد" value="' + (state.max || '') + '"></div>' +
      '</div>' +
      '<button class="btn" id="applyPrice">طبّق</button>';
    } else {
      body = '<div class="opt-list">' +
        [['new', 'الأحدث'], ['cheap', 'الأرخص أول'], ['exp', 'الأغلى أول']].map(function (o) {
          return '<button class="opt ' + (state.sort === o[0] ? 'on' : '') + '" data-sort="' + o[0] + '">' + o[1] + '</button>';
        }).join('') +
      '</div>';
    }
    var wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = '<div class="sheet-backdrop"></div><div class="sheet"><div class="sheet-head"><b>' + title + '</b><button class="sheet-x">×</button></div><div class="sheet-body">' + body + '</div></div>';
    document.body.appendChild(wrap);
    requestAnimationFrame(function () { wrap.classList.add('in'); });
    function close() { wrap.classList.remove('in'); setTimeout(function () { wrap.remove(); }, 220); }
    wrap.querySelector('.sheet-backdrop').addEventListener('click', close);
    wrap.querySelector('.sheet-x').addEventListener('click', close);
    all('[data-area]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { state.area = this.dataset.area; state.page = 1; close(); render(); });
    });
    all('[data-band]', wrap).forEach(function (b) {
      b.addEventListener('click', function () {
        if (this.dataset.band === 'all') { state.min = 0; state.max = 0; }
        else {
          var band = PRICE_BANDS.filter(function (x) { return x.id === b.dataset.band; })[0];
          state.min = band.min; state.max = band.max;
        }
        close(); render();
      });
    });
    all('[data-sort]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { state.sort = this.dataset.sort; close(); render(); });
    });
    var ap = wrap.querySelector('#applyPrice');
    if (ap) ap.addEventListener('click', function () {
      state.min = Number(wrap.querySelector('#pmin').value) || 0;
      state.max = Number(wrap.querySelector('#pmax').value) || 0;
      close(); render();
    });
  }

  /* ---------- tabbar ---------- */
  function renderTabbar() {
    var r = state.route.name;
    $('#tabbar').innerHTML = '' +
      '<a class="tab ' + (r === 'market' || r === 'detail' ? 'on' : '') + '" href="#/">' +
        '<span class="i">🏠</span>السوق</a>' +
      '<a class="tab add ' + (r === 'new' ? 'on' : '') + '" href="#/new"><span class="i">＋</span>أضف إعلان</a>' +
      '<a class="tab ' + (r === 'mine' ? 'on' : '') + '" href="#/mine"><span class="i">📋</span>إعلاناتي</a>';
  }

  /* ---------- router ---------- */
  function parseHash() {
    var h = (location.hash || '#/').replace(/^#/, '');
    var parts = h.split('/').filter(Boolean);
    if (parts[0] === 'ad' && parts[1]) return { name: 'detail', id: parts[1] };
    if (parts[0] === 'new') return { name: 'new' };
    if (parts[0] === 'mine') return { name: 'mine' };
    if (parts[0] === 'done' && parts[1]) return { name: 'done', id: parts[1] };
    return { name: 'market' };
  }

  function render() {
    state.route = parseHash();
    var app = $('#app');
    var r = state.route;
    if (r.name === 'market') app.innerHTML = marketView();
    else if (r.name === 'detail') app.innerHTML = detailView(r.id);
    else if (r.name === 'new') app.innerHTML = newView();
    else if (r.name === 'mine') app.innerHTML = mineView();
    else if (r.name === 'done') {
      var ad = ADS.filter(function (a) { return a.id === r.id; })[0];
      app.innerHTML = ad ? successView(ad) : marketView();
    }
    renderTabbar();
    bind();
    window.scrollTo(0, 0);
  }

  /* ---------- events ---------- */
  var draft = { type: 'bakari', photos: [] };

  function bind() {
    var r = state.route;

    if (r.name === 'market') {
      var q = $('#q');
      if (q) q.addEventListener('input', function () {
        state.q = this.value;
        state.page = 1;
        var res = $('#results');
        if (res) res.innerHTML = resultsHTML();
      });
      all('.chip').forEach(function (c) {
        c.addEventListener('click', function () { state.type = this.dataset.type; state.page = 1; render(); });
      });
      all('[data-sheet]').forEach(function (b) {
        b.addEventListener('click', function () { openSheet(this.dataset.sheet); });
      });
      var cb = $('#closeBanner');
      if (cb) cb.addEventListener('click', function () { store(K.banner, false); render(); });
      var cf = $('#clearFilters');
      if (cf) cf.addEventListener('click', function () {
        state.type = 'all'; state.area = 'all'; state.q = ''; state.min = 0; state.max = 0; state.page = 1;
        render();
      });
      var lm = $('#loadMore');
      if (lm) lm.addEventListener('click', function () {
        state.page++;
        var res = $('#results');
        if (res) { res.innerHTML = resultsHTML(); bind(); }
      });
    }

    if (r.name === 'detail') {
      var back = $('#back');
      if (back) back.addEventListener('click', function () { history.length > 1 ? history.back() : (location.hash = '#/'); });
      var pin = $('#pinBtn');
      if (pin) pin.addEventListener('click', function () { togglePin(this.dataset.id); });
      var del = $('#delBtn');
      if (del) del.addEventListener('click', function () { removeAd(this.dataset.id); });
      var ap = $('#approveBtn');
      if (ap) ap.addEventListener('click', function () { setStatus(this.dataset.id, 'approved'); });
      var rj = $('#rejectBtn');
      if (rj) rj.addEventListener('click', function () { setStatus(this.dataset.id, 'rejected'); });
      var rp = $('#reportBtn');
      if (rp) rp.addEventListener('click', function () { reportAd(this.dataset.id); });
    }

    if (r.name === 'new') {
      all('.type-btn').forEach(function (b) {
        b.addEventListener('click', function () {
          draft.type = this.dataset.type;
          all('.type-btn').forEach(function (x) { x.classList.remove('on'); });
          this.classList.add('on');
        });
      });
      var file = $('#file');
      if (file) file.addEventListener('change', function () { addPhotos(this.files); this.value = ''; });
      var submit = $('#submitAd');
      if (submit) submit.addEventListener('click', submitAd);
      renderPhotos();
    }

    if (r.name === 'mine') {
      all('[data-pin]').forEach(function (b) {
        b.addEventListener('click', function () { togglePin(this.dataset.pin); });
      });
      all('[data-del]').forEach(function (b) {
        b.addEventListener('click', function () { removeAd(this.dataset.del); });
      });
      all('[data-approve]').forEach(function (b) {
        b.addEventListener('click', function () { setStatus(this.dataset.approve, 'approved'); });
      });
      all('[data-reject]').forEach(function (b) {
        b.addEventListener('click', function () { setStatus(this.dataset.reject, 'rejected'); });
      });
      var ea = $('#exitAdmin');
      if (ea) ea.addEventListener('click', function () { store(K.admin, false); render(); toast('وضع الإدارة قفل'); });
    }
  }

  async function togglePin(id) {
    var ad = ADS.filter(function (a) { return a.id === id; })[0];
    if (!ad) return;
    try {
      await dataUpdate(id, { pinned: !ad.pinned });
      ad.pinned = !ad.pinned;
      toast(ad.pinned ? 'الإعلان اتثبت لفوق' : 'التثبيت اتلغى');
    } catch (e) { toast('مش قادر أعدّل الإعلان'); }
    render();
  }

  async function setStatus(id, status) {
    try {
      await dataUpdate(id, { status: status });
      var ad = ADS.filter(function (a) { return a.id === id; })[0];
      if (ad) ad.status = status;
      toast(status === 'approved' ? 'الإعلان اتنشر في السوق' : 'الإعلان اترفض');
    } catch (e) { toast('مش قادر أغيّر حالة الإعلان'); }
    render();
  }

  async function removeAd(id) {
    if (!confirm('تحذف الإعلان؟ مش هيرجع تاني.')) return;
    try {
      await dataDelete(id);
      ADS = ADS.filter(function (a) { return a.id !== id; });
      toast('الإعلان اتحذف');
      location.hash = '#/mine';
      render();
    } catch (e) { toast('مش قادر أحذف الإعلان'); }
  }

  async function reportAd(id) {
    if (!confirm('تبلّغ عن الإعلان ده؟ هنراجعه ونشيله لو مخالف.')) return;
    try {
      await dataReport(id);
      toast('شكرًا، البلاغ وصل');
    } catch (e) { toast('مش قادر أبعت البلاغ دلوقتي'); }
  }

  function addPhotos(files) {
    Array.prototype.slice.call(files).slice(0, 2 - draft.photos.length).forEach(function (f) {
      var reader = new FileReader();
      reader.onload = function (e) {
        var img = new Image();
        img.onload = function () {
          var max = 800, w = img.width, h = img.height;
          if (w > max || h > max) {
            var s = Math.min(max / w, max / h);
            w = Math.round(w * s); h = Math.round(h * s);
          }
          var c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          draft.photos.push(c.toDataURL('image/jpeg', 0.55));
          renderPhotos();
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(f);
    });
  }

  function renderPhotos() {
    var box = $('#photos');
    if (!box) return;
    box.innerHTML = draft.photos.map(function (p, i) {
      return '<div class="photo-thumb"><img src="' + p + '" alt=""><button data-i="' + i + '">×</button></div>';
    }).join('') + (draft.photos.length < 2 ? '<label class="photo-pick" for="file">+</label>' : '');
    all('button[data-i]', box).forEach(function (b) {
      b.addEventListener('click', function () { draft.photos.splice(Number(this.dataset.i), 1); renderPhotos(); });
    });
  }

  async function submitAd() {
    var err = $('#err');
    function fail(msg) {
      err.textContent = msg; err.classList.add('show');
      err.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    var title = $('#f-title').value.trim();
    var price = Number($('#f-price').value);
    var area = $('#f-area').value;
    var phone = $('#f-phone').value.replace(/\D/g, '');
    var name = $('#f-name').value.trim();
    if (!draft.photos.length) return fail('حط صورة واحدة على الأقل للحيوان');
    if (!title) return fail('اكتب عنوان للإعلان');
    if (!price || price < 100) return fail('اكتب سعر صحيح بالجنيه');
    if (!/^01[0125]\d{8}$/.test(phone)) return fail('رقم الموبايل لازم يبقى 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    if (!name) return fail('اكتب اسمك');
    err.classList.remove('show');
    var btn = $('#submitAd');
    btn.disabled = true; btn.textContent = 'بيتنشر…';
    var ad = {
      id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      type: draft.type,
      title: title,
      price: price,
      age: $('#f-age').value.trim(),
      weight: Number($('#f-weight').value) || '',
      area: area,
      name: name,
      phone: phone,
      notes: $('#f-notes').value.trim(),
      pinned: false,
      reports: 0,
      status: FB.on ? 'pending' : 'approved',
      ownerUid: myUid(),
      createdAt: Date.now(),
      photos: draft.photos.slice()
    };
    try {
      await dataCreate(ad);
    } catch (e) {
      btn.disabled = false; btn.textContent = 'انشر الإعلان';
      return fail(e.message === 'storage' ? 'مساحة الجهاز امتلأت — قلل الصور وحاول تاني' : 'مش قادر أنشر دلوقتي، جرّب تاني');
    }
    refreshAds();
    draft = { type: 'bakari', photos: [] };
    location.hash = '#/done/' + ad.id;
  }

  /* ---------- boot ---------- */
  async function boot() {
    if (CFG.firebase && CFG.firebase.projectId) {
      try {
        var base = 'https://www.gstatic.com/firebasejs/10.12.2/';
        var appMod = await import(base + 'firebase-app.js');
        var authMod = await import(base + 'firebase-auth.js');
        var fsMod = await import(base + 'firebase-firestore.js');
        var app = appMod.initializeApp(CFG.firebase);
        var auth = authMod.getAuth(app);
        var cred = await authMod.signInAnonymously(auth);
        FB.db = fsMod.getFirestore(app);
        FB.mod = fsMod;
        FB.uid = cred.user.uid;
        FB.on = true;
      } catch (e) {
        FB.on = false;
        FB.error = (e && e.message) || 'init';
      }
    }
    booting = false;
    refreshAds();
    subscribe();
    render();
  }

  if (/[?&]admin=1/.test(location.search) || /admin/.test(location.hash)) store(K.admin, true);

  window.addEventListener('hashchange', render);
  if (document.readyState !== 'loading') boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();
