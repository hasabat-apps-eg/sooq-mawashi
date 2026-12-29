/* لوحة تحكم سوق المواشي — دخول بالإيميل وكلمة السر، والمراجعة كلها عن طريق دوال
   الأمان في قاعدة البيانات (sooq.admin_*). الصفحة دي مش مربوطة بالسوق العام. */
(function () {
  'use strict';

  var CFG = window.SOOQ_CONFIG || {};
  var BUCKET = 'listing-photos';
  var SB = null;
  var me = null;
  var tab = 'pending';
  var cache = { pending: [], approved: [], rejected: [] };

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return Number(n || 0).toLocaleString('en-US'); }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2800);
  }
  function when(ts) {
    var d = new Date(ts);
    return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) + ' · ' +
      d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  }
  function photoUrl(p) {
    if (!p) return '';
    if (/^(https?:|data:)/.test(p) || p.indexOf('/') === -1) return p;
    return SB.storage.from(BUCKET).getPublicUrl(p).data.publicUrl;
  }
  function errText(e) {
    var m = (e && (e.message || e.msg || e.error_description)) || '';
    if (/NOT_ADMIN/.test(m)) return 'الحساب ده مش أدمن.';
    if (/Failed to fetch|network/i.test(m)) return 'مش قادر أوصل للسيرفر.';
    return 'حصلت مشكلة: ' + (m || 'جرّب تاني');
  }

  function client() {
    if (!SB) SB = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
      db: { schema: 'sooq' },
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
    return SB;
  }

  /* ---------- auth ---------- */
  async function showLogin(msg) {
    $('#shell').classList.add('hidden');
    $('#login').classList.remove('hidden');
    if (msg) { var e = $('#loginErr'); e.textContent = msg; e.classList.remove('hidden'); }
    else $('#loginErr').classList.add('hidden');
  }

  async function start() {
    client();
    var s = await SB.auth.getSession();
    if (!s.data || !s.data.session) return showLogin('');
    /* الزائر بيبقى عنده حساب مجهول من السوق — مش خطأ، بنقفل الجلسة دي بهدوء. */
    if (s.data.session.user && s.data.session.user.is_anonymous) {
      await SB.auth.signOut();
      return showLogin('');
    }
    var who = await SB.rpc('whoami');
    if (who.error || !who.data || !who.data.is_admin) {
      await SB.auth.signOut();
      return showLogin('الحساب ده مش أدمن على السوق.');
    }
    me = who.data;
    enter();
  }

  function enter() {
    $('#login').classList.add('hidden');
    $('#shell').classList.remove('hidden');
    $('#who').textContent = me.email || '';
    $('#ver').textContent = 'v' + (CFG.version || '');
    loadStats();
    loadTab(tab);
  }

  $('#loginForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var btn = $('#loginBtn');
    btn.disabled = true; btn.textContent = 'بيدخل…';
    var r = await SB.auth.signInWithPassword({
      email: $('#email').value.trim(),
      password: $('#pass').value
    });
    btn.disabled = false; btn.textContent = 'دخول';
    if (r.error) {
      var msg = /Invalid login/i.test(r.error.message) ? 'الإيميل أو كلمة السر غلط.' : errText(r.error);
      return showLogin(msg);
    }
    var who = await SB.rpc('whoami');
    if (who.error || !who.data || !who.data.is_admin) {
      await SB.auth.signOut();
      return showLogin('الحساب ده مش أدمن على السوق.');
    }
    me = who.data;
    $('#pass').value = '';
    enter();
  });

  $('#logout').addEventListener('click', async function () {
    await SB.auth.signOut();
    location.reload();
  });

  /* ---------- data ---------- */
  async function loadStats() {
    var r = await SB.rpc('admin_stats');
    var d = r.data || {};
    $('#stats').innerHTML =
      '<div class="stat warn"><b>' + (d.pending || 0) + '</b><span>قيد المراجعة</span></div>' +
      '<div class="stat"><b>' + (d.approved || 0) + '</b><span>منشور</span></div>' +
      '<div class="stat"><b>' + (d.reports || 0) + '</b><span>بلاغات</span></div>' +
      '<div class="stat"><b>' + (d.removals || 0) + '</b><span>طلبات حذف</span></div>';
  }

  async function loadTab(name) {
    tab = name;
    Array.prototype.slice.call(document.querySelectorAll('.tab')).forEach(function (b) {
      b.classList.toggle('on', b.dataset.tab === name);
    });
    var list = $('#list');
    list.innerHTML = '<div class="empty">بيحمّل…</div>';
    if (name === 'reports') return loadReports();
    var r = await SB.rpc('admin_listings', { p_status: name, p_limit: 200 });
    if (r.error) { list.innerHTML = '<div class="empty">' + esc(errText(r.error)) + '</div>'; return; }
    cache[name] = r.data || [];
    renderList();
  }

  function renderList() {
    var items = cache[tab] || [];
    var list = $('#list');
    if (!items.length) {
      list.innerHTML = '<div class="empty">مفيش إعلانات هنا دلوقتي.</div>';
      return;
    }
    list.innerHTML = items.map(function (a) {
      var imgs = (a.photos || []).map(function (p) {
        return '<a href="' + esc(photoUrl(p)) + '" target="_blank" rel="noopener"><img src="' + esc(photoUrl(p)) + '" alt=""></a>';
      }).join('');
      return '<div class="card" data-id="' + a.id + '">' +
        (imgs ? '<div class="imgs">' + imgs + '</div>' : '') +
        '<h3>' + esc(a.title) + ' <span class="pill ' + a.status + '">' +
          (a.status === 'pending' ? 'قيد المراجعة' : a.status === 'approved' ? 'منشور' : 'مرفوض') + '</span>' +
          (a.pinned ? ' <span class="pill pinned">مثبت</span>' : '') + '</h3>' +
        '<div class="meta"><b>' + money(a.price) + ' ج.م</b> · ' + esc(a.area) + ' · ' + esc(a.age || '—') +
          (a.weight ? ' · ' + esc(a.weight) + ' كجم' : '') + ' · ' + when(a.created_at) + '</div>' +
        '<div class="meta">البائع: <b>' + esc(a.name) + '</b> · ' +
          (a.phone ? '<a href="tel:' + esc(a.phone) + '" dir="ltr">' + esc(a.phone) + '</a>' : '—') + '</div>' +
        (a.notes ? '<div class="notes">' + esc(a.notes) + '</div>' : '') +
        '<div class="acts">' +
          (a.status !== 'approved' ? '<button class="btn small ok" data-act="approve">✅ موافقة ونشر</button>' : '') +
          (a.status !== 'rejected' ? '<button class="btn small danger" data-act="reject">✕ رفض</button>' : '') +
          '<button class="btn small ghost" data-act="pin">' + (a.pinned ? 'إلغاء التثبيت' : '📌 تثبيت') + '</button>' +
          '<button class="btn small danger" data-act="delete">🗑️ حذف نهائي</button>' +
          '<a class="btn small ghost" href="https://hasabat-apps-eg.github.io/sooq-mawashi/#/ad/' + a.id + '" target="_blank" rel="noopener">شوف في السوق</a>' +
        '</div>' +
      '</div>';
    }).join('');

    Array.prototype.slice.call(list.querySelectorAll('.card')).forEach(function (card) {
      var id = card.dataset.id;
      var ad = (cache[tab] || []).filter(function (x) { return x.id === id; })[0];
      Array.prototype.slice.call(card.querySelectorAll('[data-act]')).forEach(function (btn) {
        btn.addEventListener('click', function () { act(btn.dataset.act, ad); });
      });
    });
  }

  async function loadReports() {
    var r = await SB.rpc('admin_reports', { p_limit: 200 });
    var list = $('#list');
    if (r.error) { list.innerHTML = '<div class="empty">' + esc(errText(r.error)) + '</div>'; return; }
    var items = r.data || [];
    if (!items.length) { list.innerHTML = '<div class="empty">مفيش بلاغات ولا طلبات حذف.</div>'; return; }
    list.innerHTML = items.map(function (x) {
      return '<div class="card" data-lid="' + x.listing_id + '">' +
        '<h3><span class="pill ' + x.kind + '">' + (x.kind === 'removal' ? 'طلب حذف' : 'بلاغ') + '</span> ' +
          esc(x.listing_title || 'إعلان اتحذف') + '</h3>' +
        '<div class="meta">' + when(x.created_at) + (x.listing_status ? ' · حالة الإعلان: ' + esc(x.listing_status) : '') + '</div>' +
        (x.reason ? '<div class="notes">' + esc(x.reason) + '</div>' : '') +
        '<div class="acts">' +
          '<button class="btn small danger" data-del="' + x.listing_id + '">🗑️ حذف الإعلان</button>' +
          '<a class="btn small ghost" href="https://hasabat-apps-eg.github.io/sooq-mawashi/#/ad/' + x.listing_id + '" target="_blank" rel="noopener">شوف الإعلان</a>' +
        '</div>' +
      '</div>';
    }).join('');
    Array.prototype.slice.call(list.querySelectorAll('[data-del]')).forEach(function (b) {
      b.addEventListener('click', function () {
        deleteListing({ id: b.dataset.del, photos: [] });
      });
    });
  }

  async function act(kind, ad) {
    if (!ad) return;
    try {
      if (kind === 'approve') {
        var r = await SB.rpc('admin_set_status', { p_id: ad.id, p_status: 'approved' });
        if (r.error) throw r.error;
        toast('الإعلان اتنشر في السوق');
      } else if (kind === 'reject') {
        var r2 = await SB.rpc('admin_set_status', { p_id: ad.id, p_status: 'rejected' });
        if (r2.error) throw r2.error;
        toast('الإعلان اترفض');
      } else if (kind === 'pin') {
        var r3 = await SB.rpc('admin_set_pinned', { p_id: ad.id, p_pinned: !ad.pinned });
        if (r3.error) throw r3.error;
        toast(ad.pinned ? 'التثبيت اتلغى' : 'الإعلان اتثبت فوق');
      } else if (kind === 'delete') {
        if (!confirm('تحذف الإعلان نهائي؟ مش هيرجع تاني.')) return;
        return deleteListing(ad);
      }
      await loadStats();
      await loadTab(tab);
    } catch (e) { toast(errText(e)); }
  }

  async function deleteListing(ad) {
    if (!confirm('تحذف الإعلان نهائي؟ مش هيرجع تاني.')) return;
    try {
      var r = await SB.rpc('admin_delete', { p_id: ad.id });
      if (r.error) throw r.error;
      var paths = r.data || [];
      if (paths.length) await SB.storage.from(BUCKET).remove(paths);
      toast('الإعلان اتحذف');
      await loadStats();
      await loadTab(tab);
    } catch (e) { toast(errText(e)); }
  }

  Array.prototype.slice.call(document.querySelectorAll('.tab')).forEach(function (b) {
    b.addEventListener('click', function () { loadTab(b.dataset.tab); });
  });

  if (document.readyState !== 'loading') start();
  else document.addEventListener('DOMContentLoaded', start);
})();
