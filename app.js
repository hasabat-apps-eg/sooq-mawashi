/* سوق المواشي — تطبيق الويب
   الإعلانات بتتحفظ في Supabase (schema: sooq) والصور في Storage.
   الزائر بيقرا الإعلانات المنشورة بس، وأي إعلان جديد بيدخل «قيد المراجعة»
   لحد ما صاحب المتجر يوافق عليه من لوحة التحكم. */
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

  var K = { banner: 'sooq.banner.v3' };
  var PAGE_SIZE = 15;
  var EXPIRY_DAYS = 30;
  var IS_DEMO = /[?&]demo=1/.test(location.search);
  var CFG = window.SOOQ_CONFIG || {};
  var COLS = 'id,owner_id,type,title,price,age,weight,area,name,notes,photos,pinned,status,created_at,expires_at';
  var BUCKET = 'listing-photos';

  var SB = null, session = null, uid = null;
  var ADS = [], MINE = [];
  var booting = true, netError = null;
  var justPosted = null;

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
    var d = Math.max(0, Date.now() - new Date(ts).getTime()), m = 60000, h = 3600000, day = 86400000;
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
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function store(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }
  function read(key, dflt) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : dflt; }
    catch (e) { return dflt; }
  }
  function isExternalPath(p) { return /^(https?:|data:)/.test(p) || p.indexOf('/') === -1; }
  function photoUrl(p) {
    if (!p) return '';
    if (isExternalPath(p)) return p;
    try { return SB.storage.from(BUCKET).getPublicUrl(p).data.publicUrl; }
    catch (e) { return ''; }
  }
  function findAd(id) {
    var pool = IS_DEMO ? seedAds() : ADS.concat(MINE);
    for (var i = 0; i < pool.length; i++) if (pool[i].id === id) return pool[i];
    return null;
  }
  function isMine(ad) { return !!(uid && ad && ad.owner_id === uid); }

  /* ---------- demo (بدون سيرفر) ---------- */
  var DAY = 86400000, HR = 3600000;
  function seedAds() {
    var now = Date.now();
    return [
      { id: 's1', type: 'bakari', title: 'بقرة حلوب فريزيان', price: 92000, age: '3 سنين', weight: 480, area: 'البحيرة', name: 'محمد عبد العال', phone: '01001234567', notes: 'بقرة حلوب بتدي ٢٥ كيلو لبن في اليوم. معمولها كل التحصينات، ومفيش أي عيب. البيع بسبب السفر.', pinned: true, status: 'approved', owner_id: 'demo', demo: true, created_at: now - 3 * HR, expires_at: now + 27 * DAY, photos: ['cow1.jpg'] },
      { id: 's2', type: 'gamusi', title: 'جاموسة عشار قرب ولادة', price: 68000, age: '4 سنين', weight: 520, area: 'الشرقية', name: 'سيد أبو زيد', phone: '01112345678', notes: 'جاموسة عشار في الشهر التامن، أصل بلدي ومرباية في البيت. السعر قابل للتفاوض للجادين.', pinned: true, status: 'approved', owner_id: 'demo', demo: true, created_at: now - 6 * HR, expires_at: now + 30 * DAY, photos: ['buffalo1.jpg'] },
      { id: 's3', type: 'ghanam', title: 'خروف نعيمي للذبح', price: 8500, age: 'سنة', weight: 55, area: 'المنوفية', name: 'أحمد الشافعي', phone: '01223456789', notes: 'خرفان نعيمي وزن ٥٠–٦٠ كيلو، العدد ١٥ راس. سعر الراس ٨٥٠٠، والجملة عليها خصم.', pinned: false, status: 'approved', owner_id: 'demo', demo: true, created_at: now - 9 * HR, expires_at: now + 30 * DAY, photos: ['sheep1.jpg'] },
      { id: 's4', type: 'bakari', title: 'عجل تسمين بلدي', price: 34000, age: '8 شهور', weight: 220, area: 'الدقهلية', name: 'مصطفى النجار', phone: '01098765432', notes: 'عجل تسمين بلدي، ياكل علف وبرسيم، حالته ممتازة. موجود في سوق المنصورة.', pinned: false, status: 'approved', owner_id: 'demo', demo: true, created_at: now - 20 * HR, expires_at: now + 30 * DAY, photos: ['calf1.jpg'] },
      { id: 's5', type: 'maaez', title: 'تيس بلدي كبير', price: 5200, age: 'سنتين', weight: 45, area: 'أسيوط', name: 'جمال هريدي', phone: '01278945612', notes: 'تيس بلدي قوي، ممتاز للتربية. في تيسين تانيين لو عايز.', pinned: false, status: 'approved', owner_id: 'demo', demo: true, created_at: now - 1.2 * DAY, expires_at: now + 29 * DAY, photos: ['goat1.jpg'] },
      { id: 's6', type: 'hmar', title: 'حمار شغل قوي', price: 16000, age: '5 سنين', weight: 180, area: 'المنيا', name: 'عم رجب', phone: '01065478912', notes: 'حمار شغل بيشتغل في الأرض والكارو، مطيع ومش بيعض. مفيش أي مرض.', pinned: false, status: 'approved', owner_id: 'demo', demo: true, created_at: now - 1.5 * DAY, expires_at: now + 29 * DAY, photos: ['donkey1.jpg'] },
      { id: 's7', type: 'hsan', title: 'حصان عربي أصيل', price: 65000, age: '4 سنين', weight: 400, area: 'الجيزة', name: 'كريم فهمي', phone: '01145678912', notes: 'حصان عربي مدرب، بيتمشي تحت السرج، وهادي مع الناس. أوراقه سليمة.', pinned: false, status: 'approved', owner_id: 'demo', demo: true, created_at: now - 2 * DAY, expires_at: now + 28 * DAY, photos: ['horse1.jpg'] },
      { id: 's8', type: 'gamusi', title: 'جاموس صغير للتربية', price: 21000, age: '7 شهور', weight: 150, area: 'كفر الشيخ', name: 'عبد الله صابر', phone: '01011223344', notes: 'جاموس صغير سليم، ياكل علف، مناسب للتربية أو التسمين.', pinned: false, status: 'approved', owner_id: 'demo', demo: true, created_at: now - 2.4 * DAY, expires_at: now + 28 * DAY, photos: ['buffalo2.jpg'] },
      { id: 's9', type: 'ghanam', title: 'أغنام برقي ٢٠ راس', price: 175000, age: 'مختلف', weight: 50, area: 'مطروح', name: 'سالم العشيبي', phone: '01299887766', notes: '٢٠ راس أغنام برقي، الوزن من ٤٥ لـ٦٠ كيلو. البيع جملة فقط.', pinned: false, status: 'approved', owner_id: 'demo', demo: true, created_at: now - 3 * DAY, expires_at: now + 27 * DAY, photos: ['sheep2.jpg'] },
      { id: 's10', type: 'bakari', title: 'بقرة بلدي حامل', price: 55000, age: '5 سنين', weight: 400, area: 'سوهاج', name: 'حسن أبو ستيت', phone: '01122334455', notes: 'بقرة بلدي حامل في الشهر السادس، بتدي لبن. البيع لظروف.', pinned: false, status: 'approved', owner_id: 'demo', demo: true, created_at: now - 3.6 * DAY, expires_at: now + 26 * DAY, photos: ['cow2.jpg'] }
    ];
  }

  /* ---------- cloud data (Supabase) ---------- */
  function initClient() {
    if (SB) return SB;
    if (!window.supabase || !CFG.supabaseUrl || !CFG.supabaseKey) throw new Error('config');
    SB = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
      db: { schema: 'sooq' },
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
    return SB;
  }

  function errText(e) {
    var m = (e && (e.message || e.error_description || e.msg)) || '';
    var code = (e && (e.code || e.error)) || '';
    if (/RATE_LIMIT_HOUR/.test(m) || /RATE_LIMIT_HOUR/.test(code)) return 'نشرت إعلانات كتير من الجهاز ده في ساعة. جرّب بعد شوية.';
    if (/RATE_LIMIT_DAY/.test(m) || /RATE_LIMIT_DAY/.test(code)) return 'نشرت إعلانات كتير من الجهاز ده النهاردة. جرّب بكرة.';
    if (/QUEUE_FULL/.test(m)) return 'الإعلانات المستنية للمراجعة كتير دلوقتي. جرّب بعد شوية.';
    if (/RATE_LIMIT_REPORTS/.test(m)) return 'بعتت بلاغات كتير دلوقتي. جرّب بعد شوية.';
    if (/row-level security|violates row-level|42501/.test(m)) return 'مش مسموح بالعملية دي.';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'مش قادر أوصل للسوق. اتأكد من النت وجرّب تاني.';
    return 'حصلت مشكلة، جرّب تاني.';
  }

  async function ensureSession() {
    if (uid) return uid;
    initClient();
    var r = await SB.auth.signInAnonymously();
    if (r.error) throw r.error;
    session = r.data.session;
    uid = r.data.session ? r.data.session.user.id : null;
    if (!uid) throw new Error('session');
    return uid;
  }

  async function loadMarket() {
    initClient();
    var r = await SB.from('listings').select(COLS)
      .eq('status', 'approved')
      .gt('expires_at', new Date().toISOString())
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(300);
    if (r.error) throw r.error;
    ADS = r.data || [];
    netError = null;
  }

  async function loadMine() {
    if (!uid) { MINE = []; return; }
    initClient();
    var r = await SB.from('listings').select(COLS)
      .eq('owner_id', uid)
      .order('created_at', { ascending: false })
      .limit(100);
    if (r.error) throw r.error;
    MINE = r.data || [];
  }

  async function fetchPhone(id) {
    try {
      initClient();
      var r = await SB.rpc('listing_contact', { p_id: id });
      if (r.error) return null;
      return r.data || null;
    } catch (e) { return null; }
  }

  async function uploadPhotos(adId, blobs) {
    var u = await ensureSession();
    var paths = [];
    for (var i = 0; i < blobs.length; i++) {
      var path = u + '/' + adId + '/' + i + '.jpg';
      var up = await SB.storage.from(BUCKET).upload(path, blobs[i], { contentType: 'image/jpeg', upsert: true });
      if (up.error) {
        if (paths.length) SB.storage.from(BUCKET).remove(paths);
        throw up.error;
      }
      paths.push(path);
    }
    return paths;
  }

  async function dataCreate(ad, blobs) {
    await ensureSession();
    var paths = await uploadPhotos(ad.id, blobs);
    ad.photos = paths;
    ad.status = 'pending';
    ad.pinned = false;
    ad.created_at = new Date().toISOString();
    ad.expires_at = new Date(Date.now() + EXPIRY_DAYS * 86400000).toISOString();
    var ins = await SB.from('listings').insert(ad);
    if (ins.error) {
      SB.storage.from(BUCKET).remove(paths);
      throw ins.error;
    }
    return ad;
  }

  async function dataDeleteOwn(ad) {
    var paths = (ad.photos || []).filter(function (p) { return !isExternalPath(p); });
    if (paths.length) await SB.storage.from(BUCKET).remove(paths);
    var r = await SB.from('listings').delete().eq('id', ad.id);
    if (r.error) throw r.error;
  }

  async function dataReport(id, kind, reason) {
    await ensureSession();
    var r = await SB.from('reports').insert({ listing_id: id, kind: kind, reason: reason || '' });
    if (r.error) throw r.error;
  }

  /* ---------- filtering ---------- */
  function marketPool() {
    if (IS_DEMO) return seedAds();
    return ADS;
  }
  function filtered() {
    var cutoff = Date.now() - EXPIRY_DAYS * 86400000;
    var ads = marketPool().filter(function (a) {
      if (!a || a.status !== 'approved') return false;
      if (new Date(a.created_at).getTime() < cutoff) return false;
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
      return new Date(b.created_at) - new Date(a.created_at);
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
    var src = ad.photos && ad.photos.length ? photoUrl(ad.photos[0]) : '';
    return '' +
      '<a class="card" href="#/ad/' + ad.id + '">' +
        '<div class="thumb" style="background:linear-gradient(135deg,' + t.g1 + ',' + t.g2 + ')">' +
          (src ? '<img src="' + esc(src) + '" alt="" loading="lazy">' : '<span class="emoji">' + t.emoji + '</span>') +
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
          '<div class="card-foot"><span>' + rel(ad.created_at) + '</span>' +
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
    if (netError) {
      return '<div class="demo-note bad"><div><b>مشكلة في الاتصال.</b> السوق مش بيتحدّث دلوقتي. جرّب تحدّث الصفحة.</div></div>';
    }
    if (IS_DEMO) {
      return '<div class="demo-note"><div><b>عرض تجريبي.</b> الإعلانات اللي تحت أمثلة، وكل حاجة على الجهاز بس.</div></div>';
    }
    if (read(K.banner, true) && !ADS.length) {
      return '<div class="demo-note"><div><b>السوق لسه فاضي.</b> كن أول واحد ينشر إعلان — الإعلان بيتراجع قبل ما يظهر للناس.</div><button id="closeBanner">×</button></div>';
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
      '<div id="results">' + resultsHTML() + '</div>' +
      '<footer id="appFoot" style="padding:20px 16px 12px;text-align:center;font-size:12.5px;line-height:1.9;color:var(--muted)">' +
        '<a id="privacyLink" href="privacy.html" style="color:var(--green);font-weight:800;text-decoration:underline">سياسة الخصوصية</a>' +
        '<div style="margin-top:4px">سوق المواشي — بيع واشتري من غير وسيط</div>' +
      '</footer>';
  }

  function detailView(id) {
    var ad = findAd(id);
    if (!ad) return '<div class="empty"><div class="big">🤷</div><h3>الإعلان مش موجود</h3><p>يمكن صاحبه شاله أو الإعلان وقف.</p><a class="btn" href="#/">ارجع للسوق</a></div>';
    var t = typeOf(ad.type);
    var bg = 'linear-gradient(135deg,' + t.g1 + ',' + t.g2 + ')';
    var pics = (ad.photos && ad.photos.length) ? ad.photos.map(photoUrl) : [];
    var mine = isMine(ad);
    var pending = ad.status !== 'approved';
    return '' +
      '<div class="hero' + (pics.length > 1 ? ' multi' : '') + '" style="background:' + bg + '">' +
        (pics.length
          ? '<div class="gallery">' + pics.map(function (p) { return '<div class="gitem"><img src="' + esc(p) + '" alt=""></div>'; }).join('') + '</div>'
          : '<span class="emoji">' + t.emoji + '</span>') +
        '<button class="back" id="back">→</button>' +
      '</div>' +
      '<div class="detail-body">' +
        (ad.demo ? '<div class="pin-tag">إعلان تجريبي للعرض</div>' : '') +
        (pending ? '<div class="pin-tag warn">⏳ قيد المراجعة — مش ظاهر للناس لسه</div>' : (ad.pinned ? '<div class="pin-tag">📌 إعلان مثبت</div>' : '')) +
        '<h2>' + esc(ad.title) + '</h2>' +
        '<div class="crumb">' + t.label + ' · ' + esc(ad.area) + ' · ' + rel(ad.created_at) + '</div>' +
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
        '<div class="actions" id="contactBtns">' +
          '<a class="btn" id="callBtn" href="#" data-id="' + ad.id + '">📞 اتصل</a>' +
          '<a class="btn ghost" id="waBtn" href="#" target="_blank" rel="noopener">واتساب</a>' +
        '</div>' +
        '<div class="tip">🛡️ اتفقوا في مكان عام، واتأكد من الحيوان بنفسك قبل ما تدفع. متحوّلش عربون قبل المشاهدة.</div>' +
        '<div class="tip">🗓️ الإعلان بيقف لوحده بعد ' + EXPIRY_DAYS + ' يوم' +
          (ad.expires_at ? ' (باقي ' + Math.max(1, Math.ceil((new Date(ad.expires_at).getTime() - Date.now()) / 86400000)) + ' يوم)' : '') +
          (mine && !pending ? '، ولو عايز تشيله ابعت طلب حذف وهنشيله.' : '') + '</div>' +
        '<div class="tip">📵 رقم الموبايل بيظهر هنا وقت ما تضغط «اتصل» بس، ومش بيتباع لأي حد.</div>' +
        (!mine && !pending ? '<button class="report" id="reportBtn" data-id="' + ad.id + '">🚩 بلّغ عن الإعلان</button>' : '') +
        (mine
          ? '<div class="section-label">إدارة الإعلان</div><div style="display:flex;gap:8px;flex-wrap:wrap">' +
              (pending
                ? '<button class="btn ghost small" id="delBtn" data-id="' + ad.id + '" style="color:#b42318">حذف الإعلان</button>'
                : '<button class="btn ghost small" id="removalBtn" data-id="' + ad.id + '" style="color:#b42318">طلب حذف الإعلان</button>') +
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
        '<p class="sub">' + (pending ? 'هيظهر في السوق بعد المراجعة. هتلاقيه في «إعلاناتي» مكتوب عليه قيد المراجعة.' : 'أي حد يفتح السوق هيشوفه.') + '</p>' +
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

  function mineCard(ad) {
    var t = typeOf(ad.type);
    var pending = ad.status !== 'approved';
    var src = ad.photos && ad.photos.length ? photoUrl(ad.photos[0]) : '';
    return '<div class="mine-card">' +
      '<div class="mine-thumb" style="background:linear-gradient(135deg,' + t.g1 + ',' + t.g2 + ')">' +
        (src ? '<img src="' + esc(src) + '" alt="">' : t.emoji) +
      '</div>' +
      '<div class="mine-info"><b>' + esc(ad.title) + '</b><span>' + money(ad.price) + ' ج.م · ' + esc(ad.area) + ' · ' + rel(ad.created_at) + '</span>' +
        (pending ? '<em class="pend">قيد المراجعة</em>' : '') +
      '</div>' +
      '<div class="mine-actions">' +
        (pending
          ? '<button class="icon-btn" data-del="' + ad.id + '" title="حذف">🗑️</button>'
          : '<button class="icon-btn" data-removal="' + ad.id + '" title="طلب حذف">✋</button>') +
        '<a class="icon-btn" href="#/ad/' + ad.id + '" title="شوف">👁️</a>' +
      '</div>' +
    '</div>';
  }

  function mineView() {
    var mine = MINE.slice().sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
    var html = '<div class="page"><h2>إعلاناتي</h2><p class="sub">' + (mine.length ? mine.length + ' إعلان' : 'لسه مفيش إعلانات') + '</p>';
    if (booting) {
      html += '<div class="demo-note"><div>بيفتح…</div></div>';
    } else if (!uid) {
      html += '<div class="empty"><div class="big">📋</div><h3>مفيش إعلانات على الجهاز ده</h3><p>لو نشرت إعلان من الموبايل ده هتلاقيه هنا. الإعلان بيظهر لكل الناس بعد المراجعة.</p><a class="btn" href="#/new" style="width:auto;padding:12px 22px">أضف إعلان</a></div>';
    } else if (!mine.length) {
      html += '<div class="empty"><div class="big">📋</div><h3>مفيش إعلانات لسه</h3><p>أول إعلان بيتنشر في دقيقة.</p><a class="btn" href="#/new" style="width:auto;padding:12px 22px">أضف إعلان</a></div>';
    } else {
      html += mine.map(mineCard).join('');
      html += '<div class="hint2" style="text-align:center;margin-top:12px">الإعلان بيقف لوحده بعد ' + EXPIRY_DAYS + ' يوم. لو عايز تشيل إعلان منشور، اضغط ✋ وهوصلنا طلب الحذف.</div>';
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
      var ad = justPosted || findAd(r.id);
      app.innerHTML = ad ? successView(ad) : marketView();
    }
    renderTabbar();
    bind();
    window.scrollTo(0, 0);
  }

  /* ---------- events ---------- */
  var draft = { type: 'bakari', photos: [], blobs: [] };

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
      var call = $('#callBtn');
      if (call) call.addEventListener('click', function (e) {
        e.preventDefault();
        revealContact(this.dataset.id);
      });
      var del = $('#delBtn');
      if (del) del.addEventListener('click', function () { removeAd(this.dataset.id); });
      var rm = $('#removalBtn');
      if (rm) rm.addEventListener('click', function () { requestRemoval(this.dataset.id); });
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
      all('[data-del]').forEach(function (b) {
        b.addEventListener('click', function () { removeAd(this.dataset.del); });
      });
      all('[data-removal]').forEach(function (b) {
        b.addEventListener('click', function () { requestRemoval(this.dataset.removal); });
      });
    }
  }

  async function revealContact(id) {
    var btn = $('#callBtn');
    var wa = $('#waBtn');
    if (btn) btn.textContent = '…';
    var phone = await fetchPhone(id);
    if (!phone) {
      if (btn) btn.textContent = '📞 اتصل';
      toast('مش قادر أجيب الرقم دلوقتي');
      return;
    }
    if (btn) { btn.href = 'tel:' + phone; btn.textContent = '📞 ' + phone; }
    if (wa) wa.href = 'https://wa.me/2' + String(phone).replace(/\D/g, '');
  }

  async function removeAd(id) {
    var ad = findAd(id);
    if (!ad) return;
    if (ad.status === 'approved') { return requestRemoval(id); }
    if (!confirm('تحذف الإعلان؟ مش هيرجع تاني.')) return;
    try {
      await dataDeleteOwn(ad);
      MINE = MINE.filter(function (a) { return a.id !== id; });
      toast('الإعلان اتحذف');
      location.hash = '#/mine';
      render();
    } catch (e) { toast(errText(e)); }
  }

  async function requestRemoval(id) {
    if (!confirm('تبعت طلب للإدارة إن الإعلان يتشال؟')) return;
    try {
      await dataReport(id, 'removal', 'صاحب الإعلان طلب حذفه');
      toast('طلب الحذف وصل للإدارة');
    } catch (e) { toast(errText(e)); }
  }

  async function reportAd(id) {
    if (!confirm('تبلّغ عن الإعلان ده؟ هنراجعه ونشيله لو مخالف.')) return;
    try {
      await dataReport(id, 'report', 'بلاغ من زائر');
      toast('شكرًا، البلاغ وصل');
    } catch (e) { toast(errText(e)); }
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
          c.toBlob(function (blob) {
            if (!blob) return;
            draft.blobs.push(blob);
            draft.photos.push(URL.createObjectURL(blob));
            renderPhotos();
          }, 'image/jpeg', 0.6);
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
      b.addEventListener('click', function () {
        var i = Number(this.dataset.i);
        draft.photos.splice(i, 1);
        draft.blobs.splice(i, 1);
        renderPhotos();
      });
    });
  }

  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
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
    if (!draft.blobs.length) return fail('حط صورة واحدة على الأقل للحيوان');
    if (!title) return fail('اكتب عنوان للإعلان');
    if (!price || price < 100) return fail('اكتب سعر صحيح بالجنيه');
    if (!/^01[0125]\d{8}$/.test(phone)) return fail('رقم الموبايل لازم يبقى 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    if (!name) return fail('اكتب اسمك');
    err.classList.remove('show');
    var btn = $('#submitAd');
    btn.disabled = true; btn.textContent = 'بيتنشر…';
    var ad = {
      id: newId(),
      type: draft.type,
      title: title,
      price: price,
      age: $('#f-age').value.trim(),
      weight: Number($('#f-weight').value) || null,
      area: area,
      name: name,
      phone: phone,
      notes: $('#f-notes').value.trim(),
      status: 'pending',
      photos: []
    };
    try {
      var saved = await dataCreate(ad, draft.blobs.slice());
      justPosted = saved;
      MINE.unshift(saved);
      draft = { type: 'bakari', photos: [], blobs: [] };
      location.hash = '#/done/' + saved.id;
    } catch (e) {
      btn.disabled = false; btn.textContent = 'انشر الإعلان';
      fail(errText(e));
    }
  }

  /* ---------- boot ---------- */
  async function boot() {
    if (IS_DEMO) { booting = false; render(); return; }
    try {
      initClient();
      var s = await SB.auth.getSession();
      session = s.data ? s.data.session : null;
      uid = session ? session.user.id : null;
      await loadMarket();
      if (uid) await loadMine();
    } catch (e) {
      netError = (e && e.message) || 'init';
      ADS = [];
    }
    booting = false;
    render();
  }

  window.addEventListener('hashchange', function () {
    render();
    if (parseHash().name === 'mine' && uid) loadMine().then(render).catch(function () {});
  });
  if (document.readyState !== 'loading') boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();
