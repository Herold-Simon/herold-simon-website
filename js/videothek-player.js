/* Geschützter Player: kein Download, eingeschränkte Aufnahme-Wege. */
(function () {
  if (!window.SB || !window.VT) return;
  var sb = window.VT.sb();
  var id = new URLSearchParams(window.location.search).get("id");
  var root = document.querySelector("[data-player-root]");

  function protect(video) {
    video.setAttribute("controlsList", "nodownload noplaybackrate noremoteplayback");
    video.setAttribute("disablePictureInPicture", "");
    video.disablePictureInPicture = true;
    video.setAttribute("playsinline", "");
    video.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    video.addEventListener("dragstart", function (e) { e.preventDefault(); });

    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && ["s", "S", "u", "U", "p", "P"].indexOf(e.key) !== -1) {
        e.preventDefault();
      }
    });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) video.pause();
    });

    if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
      navigator.mediaDevices.getDisplayMedia = function () {
        return Promise.reject(new Error("Bildschirmaufnahme ist für diese Videos nicht erlaubt."));
      };
    }
  }

  (async function () {
    if (!id) { root.innerHTML = "<p>Kein Video ausgewählt.</p>"; return; }

    var session = await window.VT.getSession();
    await window.VT.loadLinkDiscount();
    var info = await sb.rpc("video_playback_info", {
      p_product_id: id,
      p_tracking_slug: window.VT.currentRef() || null
    });
    if (info.error) {
      var msg = String((info.error && info.error.message) || "");
      if (!session && msg.toLowerCase().indexOf("anmelden") !== -1) {
        window.VT.requireCustomer("videothek-ansehen.html?id=" + encodeURIComponent(id));
        return;
      }
      root.innerHTML = "<p>" + window.VT.escapeHtml(msg || "Kein Zugriff auf dieses Video.") + '</p><p><a class="btn" href="videothek.html">Zur Videothek</a></p>';
      return;
    }

    var signed = await sb.storage.from("videothek-videos").createSignedUrl(info.data.storage_path, 60 * 30);
    if (signed.error || !signed.data || !signed.data.signedUrl) {
      root.innerHTML = "<p>Das Video konnte nicht geladen werden.</p>";
      return;
    }

    var free = !!info.data.free;
    var expiry = free ? "Kostenlos" : window.VT.remainingAccessText(info.data.expires_at);
    var backHref = free ? "videothek.html" : "videothek-meine.html";
    var year = new Date().getFullYear();

    root.innerHTML =
      '<div class="vt-player-wrap" data-player-wrap>' +
        '<video data-player controls playsinline></video>' +
        '<div class="vt-player-meta" data-player-meta>' +
          "<h1>" + window.VT.escapeHtml(info.data.title) + "</h1>" +
          (info.data.subtitle ? '<p class="vt-subtitle">' + window.VT.escapeHtml(info.data.subtitle) + "</p>" : "") +
          '<p class="vt-access">' + expiry + "</p>" +
        "</div>" +
        '<p class="vt-copyright">© ' + year + " Dr. Isabell Herold</p>" +
        '<a class="vt-back" href="' + backHref + '">← Zurück</a>' +
      "</div>";

    var video = root.querySelector("[data-player]");
    var wrap = root.querySelector("[data-player-wrap]");
    var hideTimer = null;
    video.addEventListener("loadedmetadata", function () {
      if (video.videoWidth && video.videoHeight && wrap) {
        wrap.style.setProperty("--vt-video-ratio", String(video.videoWidth / video.videoHeight));
      }
    });
    function showMeta() {
      wrap.classList.add("is-ui-visible");
      clearTimeout(hideTimer);
      hideTimer = setTimeout(function () { wrap.classList.remove("is-ui-visible"); }, 2800);
    }
    wrap.addEventListener("pointerdown", showMeta);
    wrap.addEventListener("mousemove", function () {
      if (window.matchMedia("(hover: hover)").matches) return;
      showMeta();
    });
    video.src = signed.data.signedUrl;
    protect(video);
  })();
})();
