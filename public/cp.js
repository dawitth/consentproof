/*!
 * ConsentProof recorder v0.1.0 — proof of consent, not another popup.
 * MIT. ~4KB. No dependencies.
 *
 *   <script src="https://consentproof.example/cp.js" defer></script>
 *   <script>
 *     ConsentProof.init({
 *       site: "clientdomain.com",
 *       api: "https://consentproof.example",
 *       policyVersion: "2026-12-01",
 *       banner: "cookieconsent"
 *     });
 *   </script>
 *
 * Then call ConsentProof.record({ action: "accept", categories: { necessary: true, analytics: true } })
 * from your banner's handler, or add data attributes:
 *   <button data-cp-action="accept" data-cp-cats='{"analytics":true}'>Accept all</button>
 *   <button data-cp-action="reject" data-cp-cats='{}'>Reject</button>
 */
(function () {
  "use strict";
  if (window.ConsentProof) return;

  var KEY = "cp_visitor";
  var cfg = {};
  var sent = [];

  function id() {
    var v = null;
    try { v = localStorage.getItem(KEY); } catch (e) {}
    if (!v) {
      v = "v_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
      try { localStorage.setItem(KEY, v); } catch (e) {}
    }
    return v;
  }

  function post(payload) {
    var url = (cfg.api || "") + "/api/consent";
    var body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      try {
        if (navigator.sendBeacon(url, new Blob([body], { type: "application/json" }))) return;
      } catch (e) {}
    }
    if (window.fetch) {
      fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: body,
        keepalive: true,
        mode: "cors",
      }).catch(function () {});
    }
  }

  function record(opts) {
    opts = opts || {};
    var payload = {
      site: cfg.site,
      action: opts.action || "custom",
      categories: opts.categories || {},
      policyVersion: opts.policyVersion || cfg.policyVersion || "",
      banner: opts.banner || cfg.banner || "",
      bannerText: opts.bannerText || cfg.bannerText || "",
      url: location.href,
      visitor: id(),
    };
    sent.push(payload);
    post(payload);
    try {
      document.dispatchEvent(new CustomEvent("consentproof:recorded", { detail: payload }));
    } catch (e) {}
    return payload;
  }

  function init(options) {
    cfg = options || {};
    document.addEventListener("click", function (ev) {
      var el = ev.target && ev.target.closest ? ev.target.closest("[data-cp-action]") : null;
      if (!el) return;
      var cats = {};
      try { cats = JSON.parse(el.getAttribute("data-cp-cats") || "{}"); } catch (e) {}
      record({ action: el.getAttribute("data-cp-action") || "custom", categories: cats });
    }, true);
    return api;
  }

  var api = { init: init, record: record, sent: function () { return sent.slice(); } };
  window.ConsentProof = api;
})();
