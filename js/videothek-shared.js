/* Gemeinsame Hilfen für Videothek, Konto, Kasse und Player. */
(function () {
  var PAYPAL_CLIENT_ID = "ASHrcarx9NJ4Nb-qdamqc3SsmXGE6PJ9SLl4_yVPLPtmoWNjgWtERV8itle_CQ3FPg21sqMqmBEaCQsq";
  var ADMIN_EMAIL = "admin@herold-simon.de";
  var REF_KEY = "videothek_ref";
  var VISITOR_KEY = "videothek_visitor";
  var NEXT_KEY = "videothek_next";

  function sb() { return window.SB.get(); }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function formatPrice(n) {
    var v = Number(n || 0);
    return v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  }

  function saleLabel(product) {
    if (!product) return "Mieten";
    return product.sale_mode === "buy" ? "Kaufen" : "Mieten";
  }

  function accessHint(product) {
    if (!product) return "";
    if (product.sale_mode === "buy") return "Dauerhafter Zugang";
    var hours = product.rental_hours || 72;
    return hours + " Stunden Zugang";
  }

  function visitorKey() {
    try {
      var existing = localStorage.getItem(VISITOR_KEY);
      if (existing) return existing;
      var created = "v_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem(VISITOR_KEY, created);
      return created;
    } catch (e) {
      return "anon_" + Date.now();
    }
  }

  function currentRef() {
    try { return localStorage.getItem(REF_KEY) || ""; } catch (e) { return ""; }
  }

  function captureRef() {
    var params = new URLSearchParams(window.location.search);
    var ref = (params.get("ref") || "").trim().toLowerCase();
    if (!ref) return currentRef();
    try { localStorage.setItem(REF_KEY, ref); } catch (e) { /* ignorieren */ }
    if (window.SB) {
      sb().rpc("track_video_visit", { p_slug: ref, p_visitor_key: visitorKey() }).then(function () {});
    }
    return ref;
  }

  function rememberNext(url) {
    try { sessionStorage.setItem(NEXT_KEY, url || window.location.href); } catch (e) { /* ignorieren */ }
  }

  function takeNext(fallback) {
    try {
      var next = sessionStorage.getItem(NEXT_KEY);
      sessionStorage.removeItem(NEXT_KEY);
      return next || fallback || "videothek.html";
    } catch (e) {
      return fallback || "videothek.html";
    }
  }

  async function getSession() {
    return (await sb().auth.getSession()).data.session;
  }

  async function isAdminSession() {
    var session = await getSession();
    if (!session) return false;
    var res = await sb().rpc("is_admin");
    return !!(res && res.data);
  }

  async function requireCustomer(nextUrl) {
    var session = await getSession();
    if (!session) {
      rememberNext(nextUrl || window.location.href);
      window.location.href = "videothek-konto.html";
      return null;
    }
    if (await isAdminSession()) {
      window.location.href = "videothek.html";
      return null;
    }
    return session;
  }

  async function loadAccessMap() {
    var session = await getSession();
    var map = {};
    if (!session) return map;
    var res = await sb().from("video_purchases")
      .select("product_id,expires_at,sale_mode")
      .eq("user_id", session.user.id);
    (res.data || []).forEach(function (row) {
      var active = !row.expires_at || new Date(row.expires_at).getTime() > Date.now();
      if (active) map[row.product_id] = row;
    });
    var bundleIds = Object.keys(map);
    if (bundleIds.length) {
      var items = await sb().from("video_bundle_items").select("bundle_id,video_id").in("bundle_id", bundleIds);
      (items.data || []).forEach(function (item) {
        if (!map[item.video_id]) map[item.video_id] = map[item.bundle_id];
      });
    }
    return map;
  }

  function updateAccountNav() {
    var slot = document.querySelector("[data-videothek-account]");
    if (!slot || !window.SB) return;
    getSession().then(async function (session) {
      if (!session) {
        slot.innerHTML = '<a href="videothek-konto.html">Anmelden</a>';
        return;
      }
      if (await isAdminSession()) {
        slot.innerHTML = '<a href="videothek-verwaltung.html">Videothek verwalten</a>';
        return;
      }
      slot.innerHTML = '<a href="videothek-meine.html">Meine Videos</a> <a href="#" data-videothek-logout>Abmelden</a>';
      var logout = slot.querySelector("[data-videothek-logout]");
      if (logout) {
        logout.addEventListener("click", async function (e) {
          e.preventDefault();
          await sb().auth.signOut();
          window.location.href = "videothek.html";
        });
      }
    });
  }

  captureRef();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", updateAccountNav);
  } else {
    updateAccountNav();
  }

  window.VT = {
    PAYPAL_CLIENT_ID: PAYPAL_CLIENT_ID,
    ADMIN_EMAIL: ADMIN_EMAIL,
    sb: sb,
    escapeHtml: escapeHtml,
    formatPrice: formatPrice,
    saleLabel: saleLabel,
    accessHint: accessHint,
    currentRef: currentRef,
    captureRef: captureRef,
    rememberNext: rememberNext,
    takeNext: takeNext,
    getSession: getSession,
    isAdminSession: isAdminSession,
    requireCustomer: requireCustomer,
    loadAccessMap: loadAccessMap,
    updateAccountNav: updateAccountNav
  };
})();
