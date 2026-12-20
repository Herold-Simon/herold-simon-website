/* Gemeinsames JavaScript für alle Seiten */

document.addEventListener("DOMContentLoaded", function () {
  /* ---------- Mobile Navigation (Hamburger) ---------- */
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.querySelector(".main-nav");
  var header = document.querySelector(".site-header");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      nav.classList.toggle("open");
      toggle.classList.toggle("open");
    });
    nav.addEventListener("click", function (e) {
      var moreBtn = e.target.closest("[data-more-nav-toggle]");
      if (moreBtn) {
        var wrap = moreBtn.closest(".vt-more-nav");
        var open = wrap && wrap.classList.toggle("is-open");
        moreBtn.setAttribute("aria-expanded", open ? "true" : "false");
        moreBtn.textContent = open ? "Weitere Seiten ausblenden" : "Weitere Seiten";
        return;
      }
      if (!e.target.closest("a")) return;
      nav.classList.remove("open");
      toggle.classList.remove("open");
    });
  }

  /* ---------- Hero-Slider ---------- */
  var slider = document.querySelector(".hero-slider");
  if (slider) {
    var slides = slider.querySelectorAll(".slide");
    var dotsWrap = slider.querySelector(".slider-dots");
    var current = 0;
    var dots = [];

    slides.forEach(function (_, i) {
      var dot = document.createElement("button");
      dot.setAttribute("aria-label", "Bild " + (i + 1));
      dot.addEventListener("click", function () { show(i); });
      dotsWrap.appendChild(dot);
      dots.push(dot);
    });

    function show(i) {
      slides[current].classList.remove("active");
      dots[current].classList.remove("active");
      current = i;
      slides[current].classList.add("active");
      dots[current].classList.add("active");
    }

    if (slides.length) {
      show(0);
      setInterval(function () {
        show((current + 1) % slides.length);
      }, 5000);
    }
  }

  /* ---------- Dienstleistungen ein-/ausklappen ---------- */
  var servicesToggle = document.querySelector("[data-services-toggle]");
  var servicesMore = document.querySelector(".services-more");
  if (servicesToggle && servicesMore) {
    servicesToggle.addEventListener("click", function () {
      var open = servicesMore.classList.toggle("open");
      servicesToggle.textContent = open
        ? "Weniger anzeigen"
        : "Alle Dienstleistungen anzeigen";
    });
  }

  /* ---------- Team-Sektion aus Supabase laden ---------- */
  var teamGrid = document.querySelector("[data-team-grid]");
  if (teamGrid && window.SB) {
    renderTeam(teamGrid);
  }

  /* ---------- Karten: erst nach Klick interaktiv ---------- */
  document.querySelectorAll(".contact-map .map-activate").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var map = btn.closest(".contact-map");
      if (map) map.classList.add("is-active");
    });
  });

  /* ---------- Galerie aus Supabase laden ---------- */
  var randomGallery = document.querySelector("[data-gallery-random]");
  var fullGallery = document.querySelector("[data-gallery-all]");
  if ((randomGallery || fullGallery) && window.SB) {
    loadGallery(randomGallery, fullGallery);
  }

  /* ---------- Kopfzeilen-Buttons ein-/ausblenden ---------- */
  if (window.SB) {
    applyCoursesNavSetting();
    applyVideothekNavSetting();
    applyCustomerAccountNav();
    captureVideothekRef();
  }
});

function applyCustomerAccountNav() {
  var sb = window.SB.get();
  var nav = document.querySelector(".main-nav");
  if (!nav) return;
  if (!document.querySelector(".admin-header")) document.body.classList.add("vt-guest");
  sb.auth.getSession().then(function (res) {
    var session = res && res.data ? res.data.session : null;
    if (document.querySelector(".admin-header")) return;
    if (!session) {
      return null;
    }
    document.body.classList.remove("vt-guest");
    document.body.classList.add("vt-customer-session");
    document.querySelectorAll(".vt-account-icon").forEach(function (icon) { icon.remove(); });
    nav.innerHTML =
      '<a href="videothek.html">Videothek</a>' +
      '<a href="videothek-meine.html">Meine Videos</a>' +
      '<a href="videothek-konto-verwalten.html">Mein Konto</a>' +
      '<a href="#" data-videothek-logout>Abmelden</a>' +
      '<div class="vt-more-nav">' +
        '<button type="button" class="vt-more-toggle" data-more-nav-toggle aria-expanded="false">Weitere Seiten</button>' +
        '<div class="vt-more-panel">' +
          '<a href="index.html">Startseite</a>' +
          '<a href="dienstleistungen.html">Dienstleistungen</a>' +
          '<a href="akupunktur.html">Akupunktur</a>' +
          '<a href="zahnheilkunde.html">Zahnheilkunde</a>' +
          '<a href="index.html#dentalzentrum">Dentalzentrum</a>' +
          '<a href="kurse.html">Kurse</a>' +
          '<a href="index.html#kontakt">Kontakt</a>' +
          '<a href="index.html#buch">Unser Buch</a>' +
          '<a href="Bilder.html">Bilder</a>' +
        "</div>" +
      "</div>";
    var logout = nav.querySelector("[data-videothek-logout]");
    if (logout) {
      logout.addEventListener("click", async function (e) {
        e.preventDefault();
        await sb.auth.signOut();
        window.location.href = "videothek.html";
      });
    }
    applyCoursesNavSetting();
  });
}

function applyGuestAccountIcon() {
  var header = document.querySelector(".header-inner");
  if (!header || document.querySelector(".admin-header")) return;
  document.body.classList.add("vt-guest");
  document.querySelectorAll("[data-videothek-account]").forEach(function (slot) {
    slot.innerHTML = "";
  });
  if (document.querySelector(".vt-account-icon")) return;
  var link = document.createElement("a");
  link.className = "vt-account-icon";
  link.href = "videothek-konto.html";
  link.setAttribute("aria-label", "Anmelden");
  link.title = "Anmelden";
  link.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<circle cx="12" cy="8" r="3.2"></circle>' +
      '<path d="M5.2 19.2c.7-3.3 3.4-5.2 6.8-5.2s6.1 1.9 6.8 5.2"></path>' +
    "</svg>";
  header.appendChild(link);
}

function captureVideothekRef() {
  if (window.VT) return;
  var params = new URLSearchParams(window.location.search);
  var ref = (params.get("ref") || "").trim().toLowerCase();
  if (!ref || !window.SB) return;
  if (window.__vtVisitTracked) return;
  window.__vtVisitTracked = true;
  try { localStorage.setItem("videothek_ref", ref); } catch (e) { /* ignorieren */ }
  var visitor = "";
  try {
    visitor = localStorage.getItem("videothek_visitor") || "";
    if (!visitor) {
      visitor = "v_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem("videothek_visitor", visitor);
    }
  } catch (e) {
    visitor = "anon_" + Date.now();
  }
  window.SB.get().rpc("track_video_visit", { p_slug: ref, p_visitor_key: visitor }).then(function () {});
}

function applyCoursesNavSetting() {
  var sb = window.SB.get();
  sb.from("site_settings").select("value").eq("key", "show_courses_nav").maybeSingle()
    .then(function (res) {
      // Standard: anzeigen. Nur ausblenden, wenn ausdrücklich auf false gesetzt.
      if (res && res.data && res.data.value === false) {
        document.querySelectorAll('.main-nav a[href="kurse.html"]').forEach(function (link) {
          link.style.display = "none";
        });
      }
    });
}

function applyVideothekNavSetting() {
  var sb = window.SB.get();
  sb.from("site_settings").select("value").eq("key", "show_videothek_nav").maybeSingle()
    .then(function (res) {
      var show = !(res && res.data && res.data.value === false);
      document.body.classList.toggle("vt-videothek-hidden", !show);
      var loggedIn = document.body.classList.contains("vt-customer-session")
        || !!document.querySelector(".main-nav [data-videothek-logout]");
      if (!loggedIn) {
        document.querySelectorAll('.main-nav a[href="videothek.html"]').forEach(function (link) {
          if ((link.textContent || "").trim() === "Videothek") {
            link.style.display = show ? "" : "none";
          }
        });
      }
      var icon = document.querySelector(".vt-account-icon");
      if (loggedIn || document.querySelector(".admin-header")) {
        if (icon) icon.remove();
        return;
      }
      if (!show) {
        if (icon) icon.remove();
        return;
      }
      if (!icon) applyGuestAccountIcon();
    });
}

function renderTeam(container) {
  var sb = window.SB.get();
  Promise.all([
    sb.from("team_members")
      .select("slug,name,title,phone,image1_url")
      .order("sort_order", { ascending: true }),
    sb.from("site_settings").select("value").eq("key", "team_row_layout").maybeSingle(),
  ]).then(function (results) {
    var memRes = results[0];
    var layRes = results[1];
    if (memRes.error) { console.error("Team laden:", memRes.error.message); return; }
    var members = memRes.data || [];
    var layout =
      layRes && layRes.data && Array.isArray(layRes.data.value) ? layRes.data.value : [];

    var rows = chunkTeamByLayout(members, layout);
    container.innerHTML = "";
    rows.forEach(function (rowMembers) {
      var rowEl = document.createElement("div");
      rowEl.className = "team-row";
      rowEl.style.setProperty("--cols", rowMembers.length);
      rowMembers.forEach(function (m) {
        rowEl.appendChild(buildMemberCard(m));
      });
      container.appendChild(rowEl);
    });
  });
}

// Mitarbeiter anhand der gespeicherten Reihen-Aufteilung in Reihen aufteilen.
// Nicht abgedeckte Mitarbeiter bilden zusätzliche Reihen (Standard 3 pro Reihe).
function chunkTeamByLayout(members, layout) {
  var rows = [];
  var used = 0;
  for (var i = 0; i < layout.length && used < members.length; i++) {
    var size = parseInt(layout[i], 10) || 0;
    if (size < 1) size = 1;
    if (used + size > members.length) size = members.length - used;
    rows.push(members.slice(used, used + size));
    used += size;
  }
  while (used < members.length) {
    var rest = Math.min(3, members.length - used);
    rows.push(members.slice(used, used + rest));
    used += rest;
  }
  return rows;
}

function buildMemberCard(m) {
  var card = document.createElement("div");
  card.className = "member-card";

  var img = document.createElement("img");
  img.src = window.SB.imgUrl(m.image1_url);
  img.alt = m.name || "";
  img.loading = "lazy";
  card.appendChild(img);

  var info = document.createElement("div");
  info.className = "member-info";

  var title = document.createElement("span");
  title.className = "member-title";
  title.textContent = m.title || "";
  info.appendChild(title);

  var h3 = document.createElement("h3");
  h3.textContent = m.name || "";
  info.appendChild(h3);

  var phone = document.createElement("span");
  phone.className = "member-phone";
  phone.textContent = m.phone || "";
  info.appendChild(phone);

  var link = document.createElement("a");
  link.className = "btn btn-small";
  link.href = "team.html?slug=" + encodeURIComponent(m.slug);
  link.textContent = "Mehr Infos";
  info.appendChild(link);

  card.appendChild(info);

  card.style.cursor = "pointer";
  card.addEventListener("click", function (e) {
    if (e.target.closest("a")) return;
    window.location.href = link.href;
  });

  return card;
}

function loadGallery(randomContainer, fullContainer) {
  var sb = window.SB.get();
  sb.from("gallery_images")
    .select("image_url,alt")
    .order("sort_order", { ascending: true })
    .then(function (res) {
      if (res.error) { console.error("Galerie laden:", res.error.message); return; }
      var images = res.data || [];

      if (randomContainer) {
        var shuffled = images.slice().sort(function () { return Math.random() - 0.5; });
        appendImages(randomContainer, shuffled.slice(0, 4));
      }
      if (fullContainer) {
        appendImages(fullContainer, images);
      }
    });
}

function appendImages(container, images) {
  container.innerHTML = "";
  images.forEach(function (item) {
    var img = document.createElement("img");
    img.src = window.SB.imgUrl(item.image_url);
    img.alt = item.alt || "Impression aus der Pferdepraxis";
    img.loading = "lazy";
    container.appendChild(img);
  });
}
