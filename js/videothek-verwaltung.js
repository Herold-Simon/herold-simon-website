/* Admin: Videos, Bundles, Rabattcodes, Tracking-Links und Conversion. */
(function () {
  var sb = window.SB.get();
  var gate = document.querySelector("[data-gate]");
  var adminView = document.querySelector("[data-admin-view]");
  var logoutLink = document.querySelector("[data-logout]");
  var videos = [];
  var bundles = [];
  var assets = {};
  var bundleItems = {};
  var editingVideo = null;
  var editingBundle = null;
  var dragVideoRow = null;

  var toastEl = document.querySelector("[data-toast]");
  var toastTimer = null;
  function toast(msg, type) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.className = "admin-toast show" + (type ? " " + type : "");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.className = "admin-toast"; }, 3000);
  }

  function qs(sel) { return document.querySelector(sel); }
  function money(n) {
    return Number(n || 0).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  }
  function slugify(s) {
    return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "link";
  }
  function randomCode() {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    var out = "";
    for (var i = 0; i < 8; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    return out;
  }
  function normalizeDiscountCode(s) {
    return String(s || "").trim().toUpperCase().replace(/\s+/g, "").replace(/[^A-Z0-9-]/g, "");
  }
  function publicBase() {
    return window.location.origin + window.location.pathname.replace(/videothek-verwaltung\.html$/, "");
  }
  function renderQr(canvas, text) {
    return new Promise(function (resolve, reject) {
      if (!window.QRCode || typeof QRCode.toCanvas !== "function") {
        reject(new Error("QR-Bibliothek nicht geladen."));
        return;
      }
      QRCode.toCanvas(canvas, text, {
        width: canvas.width || 180,
        margin: 1,
        color: { dark: "#000000", light: "#ffffff" }
      }, function (err) {
        if (err) reject(err);
        else resolve();
      });
    });
  }
  function qrPngDataUrl(canvas) {
    var out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    var ctx = out.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, 0, 0);
    return out.toDataURL("image/png");
  }
  function trackingUrl(slug) {
    return publicBase() + "videothek.html?ref=" + encodeURIComponent(slug);
  }

  function setUploadStatus(visible, label, ratio) {
    var box = qs("[data-video-upload-status]");
    var text = qs("[data-video-upload-label]");
    var bar = qs("[data-video-upload-bar]");
    if (!box) return;
    box.hidden = !visible;
    if (text && label) text.textContent = label;
    if (bar) bar.style.width = Math.round(Math.max(0, Math.min(1, ratio || 0)) * 100) + "%";
  }

  async function uploadFile(bucket, file, onProgress) {
    if (window.VTUpload) return window.VTUpload.uploadWithProgress(bucket, file, onProgress);
    var ext = (file.name.split(".").pop() || "bin").toLowerCase();
    var name = Date.now() + "_" + Math.random().toString(36).slice(2) + "." + ext;
    var up = await sb.storage.from(bucket).upload(name, file, { cacheControl: "3600", upsert: false });
    if (up.error) throw up.error;
    if (bucket === "videothek-thumbs") return sb.storage.from(bucket).getPublicUrl(name).data.publicUrl;
    return name;
  }

  function showTab(name) {
    document.querySelectorAll("[data-admin-tab]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-admin-tab") === name);
    });
    document.querySelectorAll("[data-admin-panel]").forEach(function (panel) {
      panel.style.display = panel.getAttribute("data-admin-panel") === name ? "" : "none";
    });
  }
  document.querySelectorAll("[data-admin-tab]").forEach(function (btn) {
    btn.addEventListener("click", function () { showTab(btn.getAttribute("data-admin-tab")); });
  });

  function toggleRental(form, fieldSel) {
    var field = form.querySelector(fieldSel);
    if (field) field.style.display = form.sale_mode.value === "rent" ? "" : "none";
  }

  async function loadAll() {
    var prod = await sb.from("video_products").select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: false });
    var all = prod.data || [];
    videos = all.filter(function (p) { return p.kind === "video"; });
    bundles = all.filter(function (p) { return p.kind === "bundle"; });
    var assetRes = await sb.from("video_assets").select("product_id,storage_path");
    assets = {};
    (assetRes.data || []).forEach(function (a) { assets[a.product_id] = a.storage_path; });
    var itemRes = await sb.from("video_bundle_items").select("bundle_id,video_id,sort_order").order("sort_order", { ascending: true });
    bundleItems = {};
    (itemRes.data || []).forEach(function (item) {
      (bundleItems[item.bundle_id] = bundleItems[item.bundle_id] || []).push(item.video_id);
    });
    renderVideos();
    renderBundles();
    renderDiscountChecks();
    renderProductChecks(qs("[data-link-checks]"), []);
    await loadDiscounts();
    await loadLinks();
    await loadAccounts();
  }

  function purchaseLabel(item) {
    var title = item.title || "Unbekanntes Video";
    var mode = item.sale_mode === "buy" ? "Kauf" : "Miete";
    var until = item.expires_at
      ? "bis " + new Date(item.expires_at).toLocaleString("de-DE")
      : "dauerhaft";
    return title + " · " + mode + " · " + until;
  }

  async function loadAccounts() {
    var list = qs("[data-account-list]");
    if (!list) return;
    var res = await sb.rpc("admin_list_video_accounts");
    if (res.error) {
      list.innerHTML = "<p class=\"admin-error\">Die Nutzerkonten konnten nicht geladen werden.</p>";
      return;
    }
    var accounts = res.data || [];
    if (!accounts.length) {
      list.innerHTML = "<p class=\"admin-block-sub\">Noch keine Nutzerkonten vorhanden.</p>";
      return;
    }
    list.innerHTML = "";
    accounts.forEach(function (account) {
      var row = document.createElement("div");
      row.className = "admin-list-row vt-admin-account";
      var info = document.createElement("div");
      var name = document.createElement("span");
      name.className = "admin-list-name";
      name.textContent = account.email || "Ohne E-Mail";
      var videos = document.createElement("p");
      videos.className = "vt-admin-account-videos";
      var purchases = account.purchases || [];
      videos.textContent = purchases.length
        ? purchases.map(purchaseLabel).join(" · ")
        : "Keine gemieteten oder gekauften Videos";
      info.appendChild(name);
      info.appendChild(videos);
      var del = document.createElement("button");
      del.className = "btn btn-small btn-danger";
      del.textContent = "Konto löschen";
      del.addEventListener("click", async function () {
        if (!window.confirm("Dieses Konto wirklich löschen? Der Zugriff auf alle gemieteten und gekauften Videos geht verloren.")) return;
        var delRes = await sb.rpc("admin_delete_video_account", { p_user_id: account.id });
        if (delRes.error) {
          toast(delRes.error.message || "Konto konnte nicht gelöscht werden.", "error");
          return;
        }
        toast("Konto gelöscht.", "success");
        loadAccounts();
      });
      row.appendChild(info);
      row.appendChild(del);
      list.appendChild(row);
    });
  }

  function getDragAfterElement(container, y) {
    var els = Array.prototype.slice.call(
      container.querySelectorAll(".admin-list-row:not(.dragging)")
    );
    var closest = { offset: -Infinity, element: null };
    els.forEach(function (child) {
      var box = child.getBoundingClientRect();
      var offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) {
        closest = { offset: offset, element: child };
      }
    });
    return closest.element;
  }

  function nextSortOrder() {
    var maxOrder = 0;
    videos.concat(bundles).forEach(function (p) {
      if ((p.sort_order || 0) > maxOrder) maxOrder = p.sort_order || 0;
    });
    return maxOrder + 1;
  }

  async function persistVideoOrder() {
    var list = qs("[data-video-list]");
    if (!list) return;
    var rows = Array.prototype.slice.call(list.querySelectorAll(".admin-list-row"));
    var videoQueue = rows.map(function (row) { return row.getAttribute("data-id"); }).filter(Boolean);
    var byId = {};
    videos.concat(bundles).forEach(function (p) { byId[p.id] = p; });
    var mixed = [];
    videos.concat(bundles).slice().sort(function (a, b) {
      return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
    }).forEach(function (p) {
      if (p.kind === "video") {
        var nextId = videoQueue.shift();
        if (nextId && byId[nextId]) mixed.push(byId[nextId]);
      } else mixed.push(p);
    });
    videoQueue.forEach(function (id) {
      if (byId[id]) mixed.push(byId[id]);
    });
    var updates = [];
    var orderedVideos = [];
    mixed.forEach(function (item, idx) {
      var newOrder = idx + 1;
      if (item.kind === "video") orderedVideos.push(item);
      if (Number(item.sort_order) !== newOrder) {
        item.sort_order = newOrder;
        updates.push(sb.from("video_products").update({ sort_order: newOrder }).eq("id", item.id));
      }
    });
    if (orderedVideos.length === videos.length) videos = orderedVideos;
    if (!updates.length) return;
    var results = await Promise.all(updates);
    var failed = results.find(function (r) { return r.error; });
    if (failed) toast("Reihenfolge konnte nicht gespeichert werden.", "error");
    else toast("Reihenfolge für die Videothek gespeichert.", "success");
  }

  function renderVideos() {
    var list = qs("[data-video-list]");
    if (!videos.length) { list.innerHTML = "<p class=\"admin-block-sub\">Noch keine Videos angelegt.</p>"; return; }
    list.innerHTML = "";
    videos.forEach(function (v) {
      var row = document.createElement("div");
      row.className = "admin-list-row";
      row.setAttribute("data-id", v.id);
      row.draggable = true;

      var handle = document.createElement("span");
      handle.className = "drag-handle";
      handle.title = "Zum Sortieren ziehen";
      handle.setAttribute("role", "button");
      handle.setAttribute("aria-label", "Zum Sortieren ziehen");
      handle.textContent = "⠿";
      row.appendChild(handle);

      var name = document.createElement("span");
      name.className = "admin-list-name";
      name.textContent = v.title + (v.published ? "" : " (verborgen)");
      row.appendChild(name);

      var meta = document.createElement("span");
      meta.className = "admin-list-order";
      meta.textContent = money(v.price) + " · " + (v.sale_mode === "buy" ? "Kauf" : v.rental_hours + " Std.");
      row.appendChild(meta);

      var edit = document.createElement("button");
      edit.className = "btn btn-small";
      edit.textContent = "Bearbeiten";
      edit.addEventListener("click", function () { startVideo(v); });
      var del = document.createElement("button");
      del.className = "btn btn-small btn-danger";
      del.textContent = "Löschen";
      del.addEventListener("click", function () { deleteProduct(v); });
      row.appendChild(edit);
      row.appendChild(del);

      row.addEventListener("dragstart", function (e) {
        dragVideoRow = row;
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", v.id);
        }
        setTimeout(function () { row.classList.add("dragging"); }, 0);
      });
      row.addEventListener("dragend", function () {
        row.classList.remove("dragging");
        dragVideoRow = null;
        persistVideoOrder();
      });
      list.appendChild(row);
    });
  }

  function renderBundles() {
    var list = qs("[data-bundle-list]");
    if (!bundles.length) { list.innerHTML = "<p class=\"admin-block-sub\">Noch keine Bundles angelegt.</p>"; return; }
    list.innerHTML = "";
    bundles.forEach(function (b) {
      var row = document.createElement("div");
      row.className = "admin-list-row";
      row.innerHTML = "<span class=\"admin-list-name\"></span><span class=\"admin-list-order\"></span>";
      row.querySelector(".admin-list-name").textContent = b.title + (b.published ? "" : " (verborgen)");
      row.querySelector(".admin-list-order").textContent = money(b.price) + " · " + ((bundleItems[b.id] || []).length) + " Videos";
      var edit = document.createElement("button");
      edit.className = "btn btn-small";
      edit.textContent = "Bearbeiten";
      edit.addEventListener("click", function () { startBundle(b); });
      var del = document.createElement("button");
      del.className = "btn btn-small btn-danger";
      del.textContent = "Löschen";
      del.addEventListener("click", function () { deleteProduct(b); });
      row.appendChild(edit);
      row.appendChild(del);
      list.appendChild(row);
    });
  }

  function fillChecks(container, selected) {
    container.innerHTML = "";
    videos.forEach(function (v) {
      var label = document.createElement("label");
      label.className = "admin-check-row";
      var input = document.createElement("input");
      input.type = "checkbox";
      input.value = v.id;
      input.checked = selected.indexOf(v.id) !== -1;
      label.appendChild(input);
      label.appendChild(document.createTextNode(v.title));
      container.appendChild(label);
    });
    if (!videos.length) container.innerHTML = "<p class=\"admin-block-sub\">Bitte zuerst Videos anlegen.</p>";
  }

  var selectedVideoUrl = "";

  function formatFileSize(bytes) {
    if (bytes < 1024 * 1024) {
      return (bytes / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " KB";
    }
    return (bytes / (1024 * 1024)).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " MB";
  }

  function clearVideoSelection() {
    var dropzone = qs("[data-video-dropzone]");
    var dropText = qs("[data-video-drop-text]");
    var selected = qs("[data-video-selected]");
    var preview = qs("[data-video-preview]");
    if (selectedVideoUrl) {
      URL.revokeObjectURL(selectedVideoUrl);
      selectedVideoUrl = "";
    }
    if (dropzone) dropzone.classList.remove("is-selected");
    if (dropText) dropText.textContent = "Video auswählen";
    if (selected) {
      selected.hidden = true;
      selected.textContent = "";
    }
    if (preview) {
      preview.removeAttribute("src");
      preview.hidden = true;
      preview.load();
    }
  }

  function showVideoSelection(file) {
    var dropzone = qs("[data-video-dropzone]");
    var dropText = qs("[data-video-drop-text]");
    var selected = qs("[data-video-selected]");
    var preview = qs("[data-video-preview]");
    clearVideoSelection();
    if (!file) return;
    selectedVideoUrl = URL.createObjectURL(file);
    if (dropzone) dropzone.classList.add("is-selected");
    if (dropText) dropText.textContent = file.name;
    if (selected) {
      selected.hidden = false;
      selected.textContent = "Datei ausgewählt: " + file.name + " (" + formatFileSize(file.size) + ")";
    }
    if (preview) {
      preview.src = selectedVideoUrl;
      preview.hidden = false;
    }
  }

  function startVideo(v) {
    editingVideo = v || null;
    var form = qs("[data-video-form]");
    qs("[data-video-form-title]").textContent = v ? "Video bearbeiten" : "Video hinzufügen";
    form.id.value = v ? v.id : "";
    form.title.value = v ? v.title : "";
    form.subtitle.value = v ? (v.subtitle || "") : "";
    form.author.value = v ? (v.author || "") : "";
    form.price.value = v ? v.price : "";
    form.sale_mode.value = v ? v.sale_mode : "rent";
    form.rental_hours.value = v ? v.rental_hours : 72;
    form.published.checked = v ? v.published !== false : true;
    form.thumbnail_file.value = "";
    form.video_file.value = "";
    var preview = qs("[data-thumb-preview]");
    if (v && v.thumbnail_url) { preview.src = window.SB.imgUrl(v.thumbnail_url); preview.style.display = ""; }
    else { preview.style.display = "none"; }
    clearVideoSelection();
    qs("[data-video-current]").textContent = v && assets[v.id] ? "Aktuelles Video ist hochgeladen." : "";
    qs("[data-video-error]").textContent = "";
    setUploadStatus(false, "", 0);
    toggleRental(form, "[data-rental-hours-field]");
    form.style.display = "";
    form.scrollIntoView({ behavior: "smooth" });
  }

  function startBundle(b) {
    editingBundle = b || null;
    var form = qs("[data-bundle-form]");
    qs("[data-bundle-form-title]").textContent = b ? "Bundle bearbeiten" : "Bundle hinzufügen";
    form.id.value = b ? b.id : "";
    form.title.value = b ? b.title : "";
    form.subtitle.value = b ? (b.subtitle || "") : "";
    form.author.value = b ? (b.author || "") : "";
    form.price.value = b ? b.price : "";
    form.sale_mode.value = b ? b.sale_mode : "rent";
    form.rental_hours.value = b ? b.rental_hours : 72;
    form.published.checked = b ? b.published !== false : true;
    form.thumbnail_file.value = "";
    var preview = qs("[data-bundle-thumb-preview]");
    if (b && b.thumbnail_url) { preview.src = window.SB.imgUrl(b.thumbnail_url); preview.style.display = ""; }
    else { preview.style.display = "none"; }
    fillChecks(qs("[data-bundle-video-checks]"), b ? (bundleItems[b.id] || []) : []);
    toggleRental(form, "[data-bundle-rental-field]");
    form.style.display = "";
    form.scrollIntoView({ behavior: "smooth" });
  }

  qs("[data-new-video]").addEventListener("click", function () { startVideo(null); });
  qs("[data-cancel-video]").addEventListener("click", function () { qs("[data-video-form]").style.display = "none"; });
  qs("[data-video-list]").addEventListener("dragover", function (e) {
    e.preventDefault();
    if (!dragVideoRow) return;
    var after = getDragAfterElement(this, e.clientY);
    if (after == null) this.appendChild(dragVideoRow);
    else this.insertBefore(dragVideoRow, after);
  });
  qs("[data-new-bundle]").addEventListener("click", function () { startBundle(null); });
  qs("[data-cancel-bundle]").addEventListener("click", function () { qs("[data-bundle-form]").style.display = "none"; });
  qs("[data-video-form]").sale_mode.addEventListener("change", function () { toggleRental(qs("[data-video-form]"), "[data-rental-hours-field]"); });
  qs("[data-bundle-form]").sale_mode.addEventListener("change", function () { toggleRental(qs("[data-bundle-form]"), "[data-bundle-rental-field]"); });

  qs("[data-video-form]").thumbnail_file.addEventListener("change", function (e) {
    if (!e.target.files[0]) return;
    var img = qs("[data-thumb-preview]");
    img.src = URL.createObjectURL(e.target.files[0]);
    img.style.display = "";
  });
  qs("[data-video-form]").video_file.addEventListener("change", function (e) {
    showVideoSelection(e.target.files[0] || null);
  });
  qs("[data-bundle-form]").thumbnail_file.addEventListener("change", function (e) {
    if (!e.target.files[0]) return;
    var img = qs("[data-bundle-thumb-preview]");
    img.src = URL.createObjectURL(e.target.files[0]);
    img.style.display = "";
  });

  qs("[data-video-form]").addEventListener("submit", async function (e) {
    e.preventDefault();
    var form = e.target;
    var err = qs("[data-video-error]");
    err.textContent = "";
    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = "Wird gespeichert …";
    setUploadStatus(false, "", 0);
    try {
      var videoFile = form.video_file.files[0] || null;
      if (!videoFile && !editingVideo) throw new Error("Bitte eine Video-Datei hochladen.");
      var preparedVideo = null;
      if (videoFile) {
        setUploadStatus(true, "Video wird vorbereitet …", 0.02);
        preparedVideo = await window.VTUpload.prepareVideo(videoFile, function (label, ratio) {
          setUploadStatus(true, label, ratio);
        });
      }
      var thumb = editingVideo ? editingVideo.thumbnail_url : "";
      if (form.thumbnail_file.files[0]) {
        setUploadStatus(true, "Thumbnail wird hochgeladen …", 0.82);
        thumb = await uploadFile("videothek-thumbs", form.thumbnail_file.files[0]);
      }
      if (!thumb) throw new Error("Bitte ein Thumbnail auswählen.");
      var row = {
        kind: "video",
        title: form.title.value.trim(),
        subtitle: form.subtitle.value.trim(),
        author: form.author.value.trim(),
        thumbnail_url: thumb,
        price: Number(form.price.value),
        sale_mode: form.sale_mode.value,
        rental_hours: parseInt(form.rental_hours.value, 10) || 72,
        published: form.published.checked,
        updated_at: new Date().toISOString()
      };
      var productId = editingVideo ? editingVideo.id : null;
      if (editingVideo) {
        var up = await sb.from("video_products").update(row).eq("id", editingVideo.id);
        if (up.error) throw up.error;
      } else {
        row.sort_order = nextSortOrder();
        var ins = await sb.from("video_products").insert(row).select("id").single();
        if (ins.error) throw ins.error;
        productId = ins.data.id;
      }
      if (preparedVideo) {
        setUploadStatus(true, "Video wird hochgeladen …", 0.86);
        var path = await uploadFile("videothek-videos", preparedVideo, function (ratio) {
          setUploadStatus(true, "Video wird hochgeladen … " + Math.round(ratio * 100) + " %", 0.86 + ratio * 0.14);
        });
        var asset = await sb.from("video_assets").upsert({ product_id: productId, storage_path: path });
        if (asset.error) throw new Error("Das Video wurde hochgeladen, konnte aber nicht gespeichert werden: " + asset.error.message);
      }
      setUploadStatus(true, "Upload abgeschlossen.", 1);
      form.style.display = "none";
      await loadAll();
      toast("Video gespeichert.", "success");
    } catch (ex) {
      var message = (ex && ex.message) ? ex.message : String(ex);
      err.textContent = "Fehler beim Hochladen: " + message;
      setUploadStatus(true, "Upload fehlgeschlagen.", 0);
      toast("Video-Upload fehlgeschlagen.", "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Speichern";
    }
  });

  qs("[data-bundle-form]").addEventListener("submit", async function (e) {
    e.preventDefault();
    var form = e.target;
    var err = qs("[data-bundle-error]");
    err.textContent = "";
    var selected = Array.prototype.map.call(form.querySelectorAll("[data-bundle-video-checks] input:checked"), function (i) { return i.value; });
    if (!selected.length) { err.textContent = "Bitte mindestens ein Video auswählen."; return; }
    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      var thumb = editingBundle ? editingBundle.thumbnail_url : "";
      if (form.thumbnail_file.files[0]) thumb = await uploadFile("videothek-thumbs", form.thumbnail_file.files[0]);
      if (!thumb) throw new Error("Bitte ein Thumbnail auswählen.");
      var row = {
        kind: "bundle",
        title: form.title.value.trim(),
        subtitle: form.subtitle.value.trim(),
        author: form.author.value.trim(),
        thumbnail_url: thumb,
        price: Number(form.price.value),
        sale_mode: form.sale_mode.value,
        rental_hours: parseInt(form.rental_hours.value, 10) || 72,
        published: form.published.checked,
        updated_at: new Date().toISOString()
      };
      var bundleId = editingBundle ? editingBundle.id : null;
      if (editingBundle) {
        var up = await sb.from("video_products").update(row).eq("id", editingBundle.id);
        if (up.error) throw up.error;
        await sb.from("video_bundle_items").delete().eq("bundle_id", bundleId);
      } else {
        var ins = await sb.from("video_products").insert(row).select("id").single();
        if (ins.error) throw ins.error;
        bundleId = ins.data.id;
      }
      var items = selected.map(function (vid, idx) { return { bundle_id: bundleId, video_id: vid, sort_order: idx }; });
      var itemIns = await sb.from("video_bundle_items").insert(items);
      if (itemIns.error) throw itemIns.error;
      form.style.display = "none";
      await loadAll();
      toast("Bundle gespeichert.", "success");
    } catch (ex) {
      err.textContent = ex.message || String(ex);
    } finally {
      btn.disabled = false;
    }
  });

  function storageObjectName(url, bucket) {
    if (!url) return "";
    var marker = "/" + bucket + "/";
    var idx = String(url).indexOf(marker);
    if (idx === -1) return String(url).indexOf("/") === -1 ? String(url) : "";
    return decodeURIComponent(String(url).slice(idx + marker.length).split("?")[0]);
  }

  function accessCountLabel(count, singular, plural) {
    return count + " " + (count === 1 ? singular : plural);
  }

  async function activeAccessHolders(p) {
    var productIds = [p.id];
    if (p.kind === "video") {
      Object.keys(bundleItems).forEach(function (bundleId) {
        if ((bundleItems[bundleId] || []).indexOf(p.id) !== -1) productIds.push(bundleId);
      });
    }
    var res = await sb.from("video_purchases").select("user_id,sale_mode,expires_at").in("product_id", productIds);
    if (res.error) throw res.error;
    var now = Date.now();
    var renters = {};
    var buyers = {};
    (res.data || []).forEach(function (row) {
      var active = !row.expires_at || new Date(row.expires_at).getTime() > now;
      if (!active || !row.user_id) return;
      if (row.sale_mode === "buy") buyers[row.user_id] = true;
      else renters[row.user_id] = true;
    });
    return { renters: Object.keys(renters).length, buyers: Object.keys(buyers).length };
  }

  function deleteConfirmMessage(p, holders) {
    var kindLabel = p.kind === "bundle" ? "Bundle" : "Video";
    var parts = [];
    if (holders.renters) parts.push(accessCountLabel(holders.renters, "Mieter", "Mieter"));
    if (holders.buyers) parts.push(accessCountLabel(holders.buyers, "Käufer", "Käufer"));
    if (!parts.length) return '"' + p.title + '" wirklich löschen?';
    var who = parts.join(" und ");
    var verb = (holders.renters + holders.buyers) === 1 ? "verliert diese Person" : "verlieren diese Personen";
    return 'Für "' + p.title + '" gibt es aktuell ' + who + ". Wenn Sie das " + kindLabel + " löschen, " + verb + " den Zugang. Trotzdem löschen?";
  }

  async function deleteProduct(p) {
    var holders;
    try {
      holders = await activeAccessHolders(p);
    } catch (ex) {
      toast((ex && ex.message) || "Die Mieter konnten nicht geprüft werden.", "error");
      return;
    }
    if (!window.confirm(deleteConfirmMessage(p, holders))) return;
    var videoPath = assets[p.id] || "";
    var thumbName = storageObjectName(p.thumbnail_url, "videothek-thumbs");
    var res = await sb.from("video_products").delete().eq("id", p.id).select("id");
    if (res.error) { toast(res.error.message || "Löschen fehlgeschlagen.", "error"); return; }
    if (!res.data || !res.data.length) { toast("Das Video konnte nicht gelöscht werden.", "error"); return; }
    if (videoPath) await sb.storage.from("videothek-videos").remove([videoPath]);
    if (thumbName) await sb.storage.from("videothek-thumbs").remove([thumbName]);
    await loadAll();
    toast("Gelöscht.", "success");
  }

  function renderProductChecks(box, selected) {
    if (!box) return;
    var selectedMap = {};
    (selected || []).forEach(function (id) { selectedMap[id] = true; });
    box.innerHTML = "";
    videos.concat(bundles).forEach(function (p) {
      var label = document.createElement("label");
      label.className = "admin-check-row";
      var input = document.createElement("input");
      input.type = "checkbox";
      input.value = p.id;
      if (selectedMap[p.id]) input.checked = true;
      label.appendChild(input);
      label.appendChild(document.createTextNode(p.title + (p.kind === "bundle" ? " (Bundle)" : "")));
      box.appendChild(label);
    });
  }

  function selectedCheckIds(box) {
    if (!box) return [];
    return Array.prototype.map.call(box.querySelectorAll("input:checked"), function (i) { return i.value; });
  }

  function parsePercent(value) {
    var percent = parseInt(value, 10);
    if (!isFinite(percent) || percent < 0) return 0;
    if (percent > 100) return 100;
    return percent;
  }

  async function saveLinkProducts(linkId, productIds) {
    var del = await sb.from("video_tracking_link_products").delete().eq("link_id", linkId);
    if (del.error) return del.error;
    if (!productIds || !productIds.length) return null;
    var ins = await sb.from("video_tracking_link_products").insert(
      productIds.map(function (pid) { return { link_id: linkId, product_id: pid }; })
    );
    return ins.error || null;
  }

  function renderDiscountChecks() {
    renderProductChecks(qs("[data-discount-checks]"), []);
  }

  qs("[data-suggest-discount]").addEventListener("click", function () {
    qs("[data-discount-form]").code.value = randomCode();
  });
  qs("[data-discount-form]").addEventListener("submit", async function (e) {
    e.preventDefault();
    var err = qs("[data-discount-error]");
    err.textContent = "";
    var percent = parseInt(e.target.percent.value, 10);
    var selected = Array.prototype.map.call(document.querySelectorAll("[data-discount-checks] input:checked"), function (i) { return i.value; });
    if (!selected.length) { err.textContent = "Bitte mindestens ein Video oder Bundle auswählen."; return; }
    var code = normalizeDiscountCode(e.target.code.value);
    if (code.length < 3) {
      err.textContent = "Bitte einen Rabattcode mit mindestens 3 Zeichen eingeben.";
      return;
    }
    e.target.code.value = code;
    var ins = await sb.from("video_discount_codes").insert({ code: code, percent: percent, active: true }).select("id").single();
    if (ins.error) {
      var msg = String(ins.error.message || "");
      err.textContent = /duplicate|unique|already/i.test(msg)
        ? "Dieser Rabattcode existiert bereits."
        : msg;
      return;
    }
    var links = selected.map(function (pid) { return { code_id: ins.data.id, product_id: pid }; });
    var rel = await sb.from("video_discount_code_products").insert(links);
    if (rel.error) { err.textContent = rel.error.message; return; }
    e.target.reset();
    e.target.percent.value = 10;
    renderDiscountChecks();
    await loadDiscounts();
    toast("Rabattcode " + code + " erstellt.", "success");
  });

  async function loadDiscounts() {
    var codes = await sb.from("video_discount_codes").select("*").order("created_at", { ascending: false });
    var rels = await sb.from("video_discount_code_products").select("code_id,product_id");
    var names = {};
    videos.concat(bundles).forEach(function (p) { names[p.id] = p.title; });
    var byCode = {};
    (rels.data || []).forEach(function (r) { (byCode[r.code_id] = byCode[r.code_id] || []).push(names[r.product_id] || r.product_id); });
    var list = qs("[data-discount-list]");
    list.innerHTML = "";
    (codes.data || []).forEach(function (c) {
      var row = document.createElement("div");
      row.className = "admin-list-row vt-discount-row";
      row.innerHTML = "<span class=\"admin-list-name\"></span><span class=\"admin-list-order\"></span>";
      row.querySelector(".admin-list-name").textContent = c.code + " · " + c.percent + " %";
      row.querySelector(".admin-list-order").textContent = (byCode[c.id] || []).join(", ");
      var toggle = document.createElement("button");
      toggle.className = "btn btn-small btn-outline";
      toggle.textContent = c.active ? "Deaktivieren" : "Aktivieren";
      toggle.addEventListener("click", async function () {
        await sb.from("video_discount_codes").update({ active: !c.active }).eq("id", c.id);
        loadDiscounts();
      });
      var del = document.createElement("button");
      del.className = "btn btn-small btn-danger";
      del.textContent = "Löschen";
      del.addEventListener("click", async function () {
        await sb.from("video_discount_codes").delete().eq("id", c.id);
        loadDiscounts();
      });
      row.appendChild(toggle);
      row.appendChild(del);
      list.appendChild(row);
    });
  }

  qs("[data-link-form]").addEventListener("submit", async function (e) {
    e.preventDefault();
    var err = qs("[data-link-error]");
    err.textContent = "";
    var name = e.target.name.value.trim();
    var base = slugify(name);
    var slug = base;
    var n = 2;
    while (true) {
      var exists = await sb.from("video_tracking_links").select("id").eq("slug", slug).maybeSingle();
      if (!exists.data) break;
      slug = base + "-" + n;
      n += 1;
    }
    var percent = parsePercent(e.target.percent.value);
    var selected = selectedCheckIds(qs("[data-link-checks]"));
    var ins = await sb.from("video_tracking_links").insert({ name: name, slug: slug, discount_percent: percent }).select("id").single();
    if (ins.error) { err.textContent = ins.error.message; return; }
    if (percent > 0) {
      var relErr = await saveLinkProducts(ins.data.id, selected);
      if (relErr) { err.textContent = relErr.message; return; }
    }
    e.target.reset();
    e.target.percent.value = 0;
    renderProductChecks(qs("[data-link-checks]"), []);
    await loadLinks();
    toast("Link erstellt.", "success");
  });

  async function loadLinks() {
    var links = await sb.from("video_tracking_links").select("*").order("created_at", { ascending: false });
    var linkProducts = await sb.from("video_tracking_link_products").select("link_id,product_id");
    var visits = await sb.from("video_tracking_visits").select("link_id,visitor_key");
    var purchases = await sb.from("video_purchases").select("tracking_link_id,amount");
    var visitCount = {};
    var unique = {};
    (visits.data || []).forEach(function (v) {
      visitCount[v.link_id] = (visitCount[v.link_id] || 0) + 1;
      unique[v.link_id] = unique[v.link_id] || {};
      unique[v.link_id][v.visitor_key] = true;
    });
    var buyCount = {};
    var revenue = {};
    var totalBuys = 0;
    var trackedBuys = 0;
    var totalRevenue = 0;
    (purchases.data || []).forEach(function (p) {
      totalBuys += 1;
      totalRevenue += Number(p.amount || 0);
      if (!p.tracking_link_id) return;
      trackedBuys += 1;
      buyCount[p.tracking_link_id] = (buyCount[p.tracking_link_id] || 0) + 1;
      revenue[p.tracking_link_id] = (revenue[p.tracking_link_id] || 0) + Number(p.amount || 0);
    });
    var totalPeopleMap = {};
    (visits.data || []).forEach(function (v) {
      totalPeopleMap[v.visitor_key] = true;
    });
    var totalVisits = (visits.data || []).length;
    var totalPeople = Object.keys(totalPeopleMap).length;
    var totalRate = totalPeople ? Math.round((trackedBuys / totalPeople) * 1000) / 10 : 0;
    var totalStats = qs("[data-total-stats]");
    if (totalStats) {
      totalStats.innerHTML =
        '<div class="review-stat"><strong>' + totalVisits + "</strong><span>Besuche</span></div>" +
        '<div class="review-stat"><strong>' + totalPeople + "</strong><span>Personen</span></div>" +
        '<div class="review-stat"><strong>' + totalBuys + "</strong><span>Käufe</span></div>" +
        '<div class="review-stat"><strong>' + totalRate.toLocaleString("de-DE") + " %</strong><span>Conversion-Rate</span></div>" +
        '<div class="review-stat"><strong>' + money(totalRevenue) + "</strong><span>Umsatz</span></div>";
    }

    var names = {};
    videos.concat(bundles).forEach(function (p) { names[p.id] = p.title; });
    var productsByLink = {};
    (linkProducts.data || []).forEach(function (row) {
      (productsByLink[row.link_id] = productsByLink[row.link_id] || []).push(row.product_id);
    });
    var wrap = qs("[data-link-list]");
    wrap.innerHTML = "";
    (links.data || []).forEach(function (link) {
      var people = unique[link.id] ? Object.keys(unique[link.id]).length : 0;
      var buys = buyCount[link.id] || 0;
      var rate = people ? Math.round((buys / people) * 1000) / 10 : 0;
      var card = document.createElement("article");
      card.className = "admin-card vt-link-card";
      var scopedIds = productsByLink[link.id] || [];
      var discountText = "Kein Link-Rabatt";
      if (link.discount_percent > 0) {
        discountText = scopedIds.length
          ? link.discount_percent + " % auf " + scopedIds.map(function (id) { return names[id] || id; }).join(", ")
          : link.discount_percent + " % auf alle Videos und Bundles";
      }
      card.innerHTML =
        "<h3></h3>" +
        '<p class="vt-link-url"></p>' +
        '<p class="vt-link-discount"></p>' +
        '<canvas class="vt-qr" width="180" height="180"></canvas>' +
        '<div class="review-stats vt-link-stats"></div>' +
        '<form class="admin-form vt-link-discount-form">' +
          '<label>Rabatt in Prozent<input type="number" name="percent" min="0" max="100"></label>' +
          '<span class="admin-field-label">Rabatt gilt für</span>' +
          '<div class="vt-check-list" data-link-edit-checks></div>' +
          '<div class="admin-actions vt-link-buttons" data-link-actions>' +
            '<button type="submit" class="btn btn-small">Rabatt speichern</button>' +
          "</div>" +
        "</form>";
      card.querySelector("h3").textContent = link.name;
      card.querySelector(".vt-link-url").textContent = trackingUrl(link.slug);
      card.querySelector(".vt-link-discount").textContent = discountText;
      var editForm = card.querySelector(".vt-link-discount-form");
      editForm.percent.value = link.discount_percent || 0;
      renderProductChecks(editForm.querySelector("[data-link-edit-checks]"), scopedIds);
      editForm.addEventListener("submit", async function (ev) {
        ev.preventDefault();
        var percent = parsePercent(editForm.percent.value);
        var selected = selectedCheckIds(editForm.querySelector("[data-link-edit-checks]"));
        var upd = await sb.from("video_tracking_links").update({ discount_percent: percent }).eq("id", link.id);
        if (upd.error) { toast(upd.error.message, "error"); return; }
        var relErr = await saveLinkProducts(link.id, percent > 0 ? selected : []);
        if (relErr) { toast(relErr.message, "error"); return; }
        await loadLinks();
        toast("Link-Rabatt gespeichert.", "success");
      });
      card.querySelector(".vt-link-stats").innerHTML =
        '<div class="review-stat"><strong>' + (visitCount[link.id] || 0) + "</strong><span>Besuche</span></div>" +
        '<div class="review-stat"><strong>' + people + "</strong><span>Personen</span></div>" +
        '<div class="review-stat"><strong>' + buys + "</strong><span>Käufe</span></div>" +
        '<div class="review-stat"><strong>' + rate.toLocaleString("de-DE") + " %</strong><span>Kauf-Conversion-Rate</span></div>" +
        '<div class="review-stat"><strong>' + money(revenue[link.id] || 0) + "</strong><span>Umsatz</span></div>";
      var canvas = card.querySelector("canvas");
      var qrReady = renderQr(canvas, trackingUrl(link.slug));
      qrReady.catch(function (err) {
        toast((err && err.message) || "QR-Code konnte nicht erzeugt werden.", "error");
      });
      var copy = document.createElement("button");
      copy.type = "button";
      copy.className = "btn btn-small";
      copy.textContent = "Link kopieren";
      copy.addEventListener("click", function () {
        navigator.clipboard.writeText(trackingUrl(link.slug)).then(function () { toast("Link kopiert.", "success"); });
      });
      var download = document.createElement("button");
      download.type = "button";
      download.className = "btn btn-small btn-outline";
      download.textContent = "QR-Code speichern";
      download.addEventListener("click", function () {
        qrReady.then(function () {
          var a = document.createElement("a");
          a.href = qrPngDataUrl(canvas);
          a.download = "qr-" + link.slug + ".png";
          a.click();
        }).catch(function (err) {
          toast((err && err.message) || "QR-Code konnte nicht gespeichert werden.", "error");
        });
      });
      var del = document.createElement("button");
      del.type = "button";
      del.className = "btn btn-small btn-danger";
      del.textContent = "Löschen";
      del.addEventListener("click", async function () {
        if (!window.confirm("Diesen Link wirklich löschen?")) return;
        await sb.from("video_tracking_links").delete().eq("id", link.id);
        loadLinks();
      });
      var actions = card.querySelector("[data-link-actions]");
      actions.appendChild(copy);
      actions.appendChild(download);
      actions.appendChild(del);
      wrap.appendChild(card);
    });
  }

  logoutLink.addEventListener("click", async function (e) {
    e.preventDefault();
    await sb.auth.signOut();
    window.location.href = "admin.html";
  });

  window.requireAdminPage(sb, async function () {
    if (gate) gate.style.display = "none";
    adminView.style.display = "";
    logoutLink.style.display = "";
    await loadAll();
  });
})();
