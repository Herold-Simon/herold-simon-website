/* Übersicht der gekauften oder gemieteten Videos. */
(function () {
  if (!window.SB || !window.VT) return;
  var sb = window.VT.sb();
  var root = document.querySelector("[data-my-videos]");

  window.VT.requireCustomer("videothek-meine.html").then(async function (session) {
    if (!session) return;
    var purchases = await sb.from("video_purchases")
      .select("product_id,expires_at,sale_mode,created_at")
      .eq("user_id", session.user.id)
      .order("created_at", { ascending: false });
    var rows = (purchases.data || []).filter(function (p) {
      return !p.expires_at || new Date(p.expires_at).getTime() > Date.now();
    });
    if (!rows.length) {
      root.innerHTML = '<p>Sie haben derzeit keine freigeschalteten Videos.</p><p><a class="btn" href="videothek.html">Zur Videothek</a></p>';
      return;
    }

    var productIds = rows.map(function (r) { return r.product_id; });
    var products = await sb.from("video_products").select("id,kind,title,subtitle,thumbnail_url").in("id", productIds);
    var byId = {};
    (products.data || []).forEach(function (p) { byId[p.id] = p; });

    var bundleIds = (products.data || []).filter(function (p) { return p.kind === "bundle"; }).map(function (p) { return p.id; });
    var bundleVideos = {};
    if (bundleIds.length) {
      var items = await sb.from("video_bundle_items").select("bundle_id,video_id,sort_order").in("bundle_id", bundleIds).order("sort_order", { ascending: true });
      var videoIds = (items.data || []).map(function (i) { return i.video_id; });
      var vids = videoIds.length ? await sb.from("video_products").select("id,title").in("id", videoIds) : { data: [] };
      var vmap = {};
      (vids.data || []).forEach(function (v) { vmap[v.id] = v; });
      (items.data || []).forEach(function (item) {
        (bundleVideos[item.bundle_id] = bundleVideos[item.bundle_id] || []).push(vmap[item.video_id]);
      });
    }

    root.innerHTML = rows.map(function (row) {
      var p = byId[row.product_id];
      if (!p) return "";
      var expiry = row.expires_at
        ? "Zugang bis " + new Date(row.expires_at).toLocaleString("de-DE")
        : "Dauerhafter Zugang";
      var actions = p.kind === "video"
        ? '<a class="btn" href="videothek-ansehen.html?id=' + encodeURIComponent(p.id) + '">Ansehen</a>'
        : (bundleVideos[p.id] || []).filter(Boolean).map(function (v) {
            return '<a class="btn btn-small" href="videothek-ansehen.html?id=' + encodeURIComponent(v.id) + '">' + window.VT.escapeHtml(v.title) + "</a>";
          }).join(" ");
      return '<article class="vt-my-card"><h2>' + window.VT.escapeHtml(p.title) + "</h2><p>" + expiry + "</p><div class=\"vt-my-actions\">" + actions + "</div></article>";
    }).join("");
  });
})();
