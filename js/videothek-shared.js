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

  function isFreeVideo(product) {
    return !!product && product.kind === "video" && Number(product.price) <= 0;
  }

  function canWatchFree(product) {
    if (!product || product.kind !== "video") return false;
    if (isFreeVideo(product)) return true;
    return linkPercent(product) >= 100;
  }

  function ownedBadge(inline) {
    return '<span class="' + (inline ? "vt-owned-inline" : "vt-owned-tag") + '"><span aria-hidden="true">✓</span> Im Besitz</span>';
  }

  function remainingAccessText(expiresAt) {
    if (!expiresAt) return "Dauerhafter Zugang";
    var end = new Date(expiresAt).getTime();
    if (!isFinite(end)) return "Dauerhafter Zugang";
    var ms = end - Date.now();
    if (ms <= 0) return "Zugang abgelaufen";
    var minutes = Math.max(1, Math.round(ms / 60000));
    if (minutes < 60) {
      return minutes === 1 ? "Noch 1 Minute Zugang" : "Noch " + minutes + " Minuten Zugang";
    }
    var hours = Math.max(1, Math.round(ms / 3600000));
    return hours === 1 ? "Noch 1 Stunde Zugang" : "Noch " + hours + " Stunden Zugang";
  }

  function accessHint(product, purchase) {
    if (purchase) {
      if (purchase.sale_mode === "buy" || !purchase.expires_at) return "Dauerhafter Zugang";
      return remainingAccessText(purchase.expires_at);
    }
    if (!product) return "";
    if (canWatchFree(product)) return "Kostenlos";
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

  var linkDiscountInfo = { percent: 0, all_products: false, product_ids: [] };
  var linkDiscountReady = null;

  function loadLinkDiscount() {
    if (linkDiscountReady) return linkDiscountReady;
    var slug = currentRef();
    if (!slug) {
      linkDiscountReady = Promise.resolve(linkDiscountInfo);
      return linkDiscountReady;
    }
    linkDiscountReady = sb().rpc("video_link_discounts", { p_slug: slug }).then(function (res) {
      if (res && res.data) linkDiscountInfo = res.data;
      return linkDiscountInfo;
    }).catch(function () {
      return linkDiscountInfo;
    });
    return linkDiscountReady;
  }

  function linkPercent(product) {
    if (!product || isFreeVideo(product)) return 0;
    var pct = Number(linkDiscountInfo.percent || 0);
    if (pct <= 0) return 0;
    if (linkDiscountInfo.all_products) return pct;
    var ids = linkDiscountInfo.product_ids || [];
    return ids.indexOf(product.id) !== -1 ? pct : 0;
  }

  function discountedPrice(product) {
    var pct = linkPercent(product);
    var price = Number(product && product.price || 0);
    if (!pct) return price;
    return Math.round(price * (100 - pct)) / 100;
  }

  function priceHtml(product) {
    var pct = linkPercent(product);
    var current = formatPrice(product && product.price);
    if (!pct) return current;
    return '<span class="vt-price-old">' + current + "</span> " + formatPrice(discountedPrice(product));
  }

  function captureRef() {
    var params = new URLSearchParams(window.location.search);
    var ref = (params.get("ref") || "").trim().toLowerCase();
    if (!ref) return currentRef();
    try { localStorage.setItem(REF_KEY, ref); } catch (e) { /* ignorieren */ }
    if (window.SB && !window.__vtVisitTracked) {
      window.__vtVisitTracked = true;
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
      slot.innerHTML = "";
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
    loadLinkDiscount: loadLinkDiscount,
    linkPercent: linkPercent,
    discountedPrice: discountedPrice,
    priceHtml: priceHtml,
    saleLabel: saleLabel,
    isFreeVideo: isFreeVideo,
    canWatchFree: canWatchFree,
    remainingAccessText: remainingAccessText,
    accessHint: accessHint,
    ownedBadge: ownedBadge,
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
