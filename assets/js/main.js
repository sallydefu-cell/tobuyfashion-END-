/* ==========================================================================
   tobuyfashion.com — site JS (vanilla, no framework, no jQuery)
   1. Mobile navigation
   2. CMS page content: fetch content/<page>.json (Decap CMS data) and
      fill every [data-cms="key"] element; hero image binds home.json
   3. Products: fetch products.json, render 40 cards (5 categories x 8),
      category filter tabs
   4. Product detail page (product.html?index=N)
   5. Inquiry forms: every form.inquiry-form / form#inquiry-form on the page
      gets honeypot + validity + AJAX-to-Web3Forms (JSON API) handling.
      Modules are try/catch-isolated so one failing module can never
      break the others.
   Data shapes:
     content/<page>.json  -> { "key": "text", ... }          (flat, CMS-edited)
     products.json        -> { "products": [{category,name,image}, ...] }
   ========================================================================== */
(function () {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------- 1. mobile navigation ---------- */
  try {
    var navToggle = document.querySelector(".nav-toggle");
    var mainNav = document.getElementById("main-nav");
    if (navToggle && mainNav) {
      navToggle.addEventListener("click", function () {
        var open = mainNav.classList.toggle("open");
        navToggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
      mainNav.addEventListener("click", function (e) {
        if (e.target.closest("a") && mainNav.classList.contains("open")) {
          mainNav.classList.remove("open");
          navToggle.setAttribute("aria-expanded", "false");
        }
      });
    }
  } catch (err) { /* nav is non-critical */ }

  /* ---------- 2. CMS page content loader ---------- */
  try {
    var pageName = document.body.getAttribute("data-page");
    if (pageName) {
      fetch("content/" + pageName + ".json", { cache: "no-cache" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (data) {
          /* text blocks: every element carrying data-cms gets its copy
             from the JSON file of the same key (edited in Decap CMS) */
          document.querySelectorAll("[data-cms]").forEach(function (el) {
            var key = el.getAttribute("data-cms");
            var value = data[key];
            if (typeof value === "string" && value) el.textContent = value;
          });
          /* image slots: an element with data-cms-image="hero_image" etc.
             swaps its placeholder for the uploaded image, which fills
             the whole container (no frame, no padding) */
          document.querySelectorAll("[data-cms-image]").forEach(function (el) {
            var src = data[el.getAttribute("data-cms-image")];
            if (src) {
              var alt = data[el.getAttribute("data-cms-image") + "_alt"] || "Product image";
              el.innerHTML = '<img src="' + esc(src) + '" alt="' + esc(alt) + '">';
            }
          });
          /* site-wide logo (content/site.json): replaces the header logo
             everywhere when uploaded in Decap CMS */
          if (data.site_logo) {
            document.querySelectorAll(".logo-img").forEach(function (img) {
              img.src = data.site_logo;
              img.style.display = "";
            });
          }
        })
        .catch(function () { /* offline / file:// — leave placeholders empty */ });
    }
  } catch (err) { /* CMS loader is non-critical */ }

  /* ---------- 3. products: load, render, filter ---------- */
  try {
    var grid = document.getElementById("product-grid");
    var tabsWrap = document.getElementById("filter-tabs");
    var statusEl = document.getElementById("grid-status");

    function cardHTML(p, index) {
      var media = p.image
        ? '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy">'
        : '<div class="img-placeholder" role="img" aria-label="' + esc(p.name) + '"></div>';
      return '' +
        '<a class="product-card" data-category="' + esc(p.category || p.name) + '" href="product.html?index=' + index + '" aria-label="' + esc(p.name) + ' product detail">' +
          media +
          '<p class="product-name">' + esc(p.name) + "</p>" +
        "</a>";
    }

    function renderGrid(products, category) {
      var list = [];
      products.forEach(function (p, i) {
        if (!category || category === "all" || (p.category || p.name) === category) list.push({ p: p, i: i });
      });
      grid.innerHTML = list.map(function (item) { return cardHTML(item.p, item.i); }).join("");
    }

    function setActiveTab(category) {
      if (!tabsWrap) return;
      tabsWrap.querySelectorAll(".filter-tab").forEach(function (btn) {
        btn.setAttribute("aria-pressed", btn.getAttribute("data-category") === category ? "true" : "false");
      });
    }

    if (grid) {
      var initial = "all";
      try {
        var q = new URLSearchParams(window.location.search).get("category");
        if (q) initial = q;
      } catch (err) { /* no URLSearchParams support — keep default */ }

      if (statusEl) statusEl.remove();

      fetch("products.json", { cache: "no-cache" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (data) {
          var products = Array.isArray(data) ? data : (data.products || []);
          if (!products.length) throw new Error("empty");
          if (tabsWrap) {
            tabsWrap.addEventListener("click", function (e) {
              var btn = e.target.closest(".filter-tab");
              if (!btn) return;
              var category = btn.getAttribute("data-category");
              setActiveTab(category);
              renderGrid(products, category);
              var url = category === "all" ? "products.html" : "products.html?category=" + encodeURIComponent(category);
              if (history.replaceState) history.replaceState(null, "", url);
            });
          }
          setActiveTab(initial);
          renderGrid(products, initial);
        })
        .catch(function () {
          if (statusEl) {
            statusEl.textContent = "Product data could not be loaded. This page must be served over HTTP (it will not load from a local file:// path).";
          }
        });
    }
  } catch (err) { /* product grid is non-critical */ }

  /* ---------- 4. product detail page (product.html?index=N) ---------- */
  try {
    var pdImage = document.getElementById("pd-image");
    if (pdImage) {
      var pdName = document.getElementById("pd-name");
      var pdPrev = document.getElementById("pd-prev");
      var pdNext = document.getElementById("pd-next");
      var pdInquiry = document.getElementById("pd-inquiry");
      var pdMail = document.getElementById("pd-mail");

      fetch("products.json", { cache: "no-cache" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (data) {
          var products = Array.isArray(data) ? data : (data.products || []);
          var total = products.length;
          var idx = 0;
          try {
            var v = parseInt(new URLSearchParams(window.location.search).get("index"), 10);
            if (!isNaN(v) && v >= 0 && v < total) idx = v;
          } catch (err) { /* keep 0 */ }

          function show(i) {
            var p = products[i];
            pdImage.innerHTML = p.image
              ? '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '">'
              : '<div class="img-placeholder" role="img" aria-label="' + esc(p.name) + '"></div>';
            pdName.textContent = p.name;
            document.title = p.name + " — TobuyFashion";
            var prev = (i - 1 + total) % total;
            var next = (i + 1) % total;
            pdPrev.href = "product.html?index=" + prev;
            pdPrev.textContent = "Previous Product";
            pdNext.href = "product.html?index=" + next;
            pdNext.textContent = "Next Product";
            /* Online Inquiry → Contact Us 询盘表单；Email Us → mailto */
            pdInquiry.href = "contact.html?subject=" + encodeURIComponent(p.name);
            if (pdMail) pdMail.href = "mailto:sales@tobuyfashion.com?subject=" + encodeURIComponent("Inquiry: " + p.name);
          }
          show(idx);
        })
        .catch(function () {
          pdImage.innerHTML = '<div class="img-placeholder" role="img" aria-label="Product image placeholder"></div>';
          if (pdName) pdName.textContent = "Product";
        });
    }
  } catch (err) { /* detail page is non-critical */ }

  /* ---------- 5. inquiry forms (isolated IIFE; direct bind + delegation fallback) ---------- */
  (function () {
    var LOG = "[inquiry-form]";
    function log() {
      try {
        var args = [LOG];
        for (var i = 0; i < arguments.length; i++) args.push(arguments[i]);
        console.log.apply(console, args);
      } catch (err) { /* logging must never break submission */ }
    }

    /* shared submit logic — never throws synchronously */
    function handleSubmit(form, e) {
      log("submit event fired on", form.id || form.className || "form");

      /* Honeypot filled => silent accept (bot) */
      var hp = form.querySelector('input[name="_gotcha"]');
      if (hp && hp.value) {
        log("honeypot tripped — silent return, no request sent. Value was:", JSON.stringify(hp.value.slice(0, 40)));
        e.preventDefault();
        return;
      }

      if (!form.checkValidity()) {
        log("checkValidity() = false — native validation will show hints");
        return; /* let the browser show native validation bubbles */
      }
      log("checkValidity() = true");

      e.preventDefault(); /* never use native navigation submit */
      log("starting fetch →", form.action);

      var btn = form.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }

      /* Web3Forms JSON API: send all fields except the local honeypot
         (_gotcha is checked above and is not part of the payload) */
      var payload = {};
      try {
        var fd = new FormData(form);
        fd.forEach(function (value, key) {
          if (key === "_gotcha") return;
          payload[key] = value;
        });
      } catch (err) {
        log("could not read form data:", (err && err.message) || err);
      }
      log("request payload keys:", Object.keys(payload).join(", "));

      /* Guard: if the key is still the placeholder, the form will 400.
         Point the maintainer at the single place to fix it. */
      if (payload.access_key === "YOUR_WEB3FORMS_ACCESS_KEY") {
        log("ERROR: access_key is still the placeholder — replace it in contact.html (the hidden field, single source of truth). Submission will fail until then.");
      }

      fetch(form.action, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (r) {
          log("response HTTP", r.status);
          return r.text().then(function (text) {
            log("response body:", text.slice(0, 200));
            var data = {};
            try { data = JSON.parse(text); } catch (err) { log("response is not JSON"); }
            /* Web3Forms answers {"success":true,"message":...}; accept it
               even on a non-200 status, same as a plain r.ok */
            if (r.ok || data.success === true || data.success === "true") {
              form.reset();
              setStatus(form, "ok", "Thank you — your inquiry has been sent. We will reply by email or WhatsApp.");
            } else {
              throw new Error(data.message || "Form submission failed.");
            }
          });
        })
        .catch(function (err) {
          log("submit failed (network or API error):", (err && err.message) || err);
          setStatus(form, "err", "Something went wrong sending your inquiry. Please email us directly at sales@tobuyfashion.com.");
        })
        .finally(function () {
          if (btn) { btn.disabled = false; btn.textContent = "Send Inquiry"; }
        });
    }

    function setStatus(form, cls, text) {
      var box = form.querySelector(".form-status");
      if (!box && form.id === "inquiry-form") box = document.getElementById("form-status");
      if (!box) { log("no status box found on page"); return; }
      box.className = "form-status " + cls;
      box.textContent = text;
    }

    function bindInquiryForm(form) {
      if (!form) return;
      if (form.getAttribute("data-bound") === "1") {
        log("skip — already bound:", form.id || form.className);
        return;
      }
      form.setAttribute("data-bound", "1");
      log("bound:", form.id || form.className, "→", form.action);

      /* Autofill/password-manager extensions love to fill off-screen text
         inputs. Real bots only set .value via JS and never interact with
         the page — so we clear the honeypot whenever a HUMAN signal occurs
         (bind time, user focuses any field, shortly after load). A value
         that survives all three is treated as a bot at submit time. */
      var hpInput = form.querySelector('input[name="_gotcha"]');
      function clearHoneypot(reason) {
        if (hpInput && hpInput.value) {
          log("honeypot auto-filled — cleared (" + reason + "):", JSON.stringify(hpInput.value.slice(0, 40)));
          hpInput.value = "";
        }
      }
      try {
        clearHoneypot("at bind");
        form.addEventListener("focusin", function () { clearHoneypot("user focused a field"); });
        window.addEventListener("load", function () {
          setTimeout(function () { clearHoneypot("after page load"); }, 1500);
        });
      } catch (err) { /* ignore */ }

      /* prefill Content from ?subject= — must never block binding */
      try {
        var subject = new URLSearchParams(window.location.search).get("subject");
        if (subject) {
          var msg = form.querySelector("#content");
          if (msg && !msg.value) {
            msg.value = "Hello, I would like a quotation for: " + subject + ".";
            log("prefilled #content from ?subject=");
          }
        }
      } catch (err) { log("prefill skipped:", (err && err.message) || err); }

      form.addEventListener("submit", function (e) { handleSubmit(form, e); });
    }

    function bindAll() {
      try {
        var forms = document.querySelectorAll("form.inquiry-form, form#inquiry-form");
        log("found", forms.length, "inquiry form(s) on page");
        forms.forEach(bindInquiryForm);
      } catch (err) {
        log("bindAll error:", (err && err.message) || err);
      }
    }

    /* DOM-ready guard: safe even if defer is ever removed */
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", bindAll);
    } else {
      bindAll();
    }

    /* Delegation fallback (capture phase): if a submit reaches an UNBOUND
       inquiry form, handle it here. This guarantees submission works even
       if direct binding was skipped, raced, or bound a duplicate node. */
    document.addEventListener("submit", function (e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches("form.inquiry-form, form#inquiry-form")) return;
      if (t.getAttribute("data-bound") === "1") return; /* direct listener handles it */
      log("delegation fallback caught submit on unbound form");
      handleSubmit(t, e);
    }, true);
  })();
})();
