// Star Citizen Helper: ad loader, cookie consent helper and contact email.
// Ads load only on the public site, only when web/config.js has a valid
// publisher ID, and only after the visitor clicks Accept.
// Shared by the main page and the About and Privacy pages.

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.SchAds = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var CONSENT_KEY = "sch_ads_consent_v1";
  var CONSENT_BAR_ID = "consent-bar";
  var CONSENT_BUTTON_ID = "consent-accept";
  var SCRIPT_ID = "sch-adsense-script";
  var SCRIPT_URL = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js";
  var PUBLISHER_RE = /^ca-pub-\d{10,20}$/;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var SLOT_RE = /^\d+$/;
  var AD_SPOTS = ["top", "inContent", "bottom"];

  function configOf() {
    if (typeof window !== "undefined" && window.SCH_CONFIG) return window.SCH_CONFIG;
    return {};
  }

  function locationOf() {
    return typeof location !== "undefined" ? location : {};
  }

  function isLocalHost(hostname) {
    var host = String(hostname || "").toLowerCase();
    return (
      host === "" ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "[::1]"
    );
  }

  function publisherIdOf(cfg) {
    var raw = String((cfg && cfg.adsPublisherId) || "").trim();
    return PUBLISHER_RE.test(raw) ? raw : "";
  }

  function contactEmailOf(cfg) {
    var raw = String((cfg && cfg.contactEmail) || "").trim();
    return EMAIL_RE.test(raw) ? raw : "";
  }

  // True only when ads are switched on, the publisher ID is valid, and the
  // page is served over http or https on a real site (not localhost).
  function canRunAds(cfg, loc) {
    cfg = cfg || configOf();
    loc = loc || locationOf();
    if (cfg.adsEnabled !== true) return false;
    if (!publisherIdOf(cfg)) return false;
    if (isLocalHost(loc.hostname)) return false;
    var proto = String(loc.protocol || "");
    return proto === "https:" || proto === "http:";
  }

  // The consent bar shows on the public site whenever ads are switched on,
  // even before a publisher ID is set, so visitors can accept once.
  function needsConsentNotice(cfg, loc) {
    cfg = cfg || configOf();
    loc = loc || locationOf();
    if (cfg.adsEnabled !== true) return false;
    if (isLocalHost(loc.hostname)) return false;
    var proto = String(loc.protocol || "");
    return proto === "https:" || proto === "http:";
  }

  function storageOf() {
    try {
      return typeof localStorage !== "undefined" ? localStorage : null;
    } catch (err) {
      return null;
    }
  }

  function hasConsent(storage) {
    try {
      storage = storage || storageOf();
      return !!storage && storage.getItem(CONSENT_KEY) === "accepted";
    } catch (err) {
      return false;
    }
  }

  function saveConsent(storage) {
    try {
      storage = storage || storageOf();
      if (!storage) return false;
      storage.setItem(CONSENT_KEY, "accepted");
      return true;
    } catch (err) {
      return false;
    }
  }

  // Attributes for one AdSense responsive display unit. The slot ID is
  // optional for display units, so only add it when it is set in config.
  function unitAttributes(cfg, spot) {
    var attrs = {
      "data-ad-client": publisherIdOf(cfg),
      "data-ad-format": "auto",
      "data-full-width-responsive": "true",
    };
    var slots = (cfg && cfg.adSlots) || {};
    var slot = String(slots[spot] || "").trim();
    if (SLOT_RE.test(slot)) attrs["data-ad-slot"] = slot;
    return attrs;
  }

  function injectScript(doc, client) {
    if (!doc || doc.getElementById(SCRIPT_ID)) return;
    var script = doc.createElement("script");
    script.id = SCRIPT_ID;
    script.setAttribute("id", SCRIPT_ID);
    script.async = true;
    script.src = SCRIPT_URL + "?client=" + encodeURIComponent(client);
    script.setAttribute("crossorigin", "anonymous");
    (doc.head || doc.documentElement).appendChild(script);
  }

  // Build one AdSense unit in each empty .ad-slot wrapper and load Google's
  // script once. Must only be called after consent and the ads gate pass.
  function activate(doc, cfg) {
    doc = doc || (typeof document !== "undefined" ? document : null);
    cfg = cfg || configOf();
    var client = publisherIdOf(cfg);
    if (!doc || !client) return 0;

    var wrappers = doc.querySelectorAll(".ad-slot[data-ad-spot]");
    var count = 0;
    for (var i = 0; i < wrappers.length; i++) {
      var wrap = wrappers[i];
      var spot = wrap.getAttribute("data-ad-spot");
      if (AD_SPOTS.indexOf(spot) === -1) continue;
      if (wrap.querySelector("ins.adsbygoogle")) continue;

      var ins = doc.createElement("ins");
      ins.className = "adsbygoogle";
      ins.style.display = "block";
      var attrs = unitAttributes(cfg, spot);
      Object.keys(attrs).forEach(function (name) {
        ins.setAttribute(name, attrs[name]);
      });
      wrap.appendChild(ins);
      wrap.hidden = false;
      wrap.classList.add("is-live");
      count += 1;
      if (typeof window !== "undefined") {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      }
    }
    injectScript(doc, client);
    return count;
  }

  function fillContactEmail(doc, cfg) {
    doc = doc || (typeof document !== "undefined" ? document : null);
    if (!doc) return;
    cfg = cfg || configOf();
    var nodes = doc.querySelectorAll("[data-contact-email]");
    if (!nodes.length) return;
    var email = contactEmailOf(cfg);
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      while (node.firstChild) node.removeChild(node.firstChild);
      if (email) {
        var link = doc.createElement("a");
        link.href = "mailto:" + email;
        link.textContent = email;
        node.appendChild(link);
      } else {
        node.textContent = "Email address coming soon.";
      }
    }
  }

  // On phone widths the top ad moves below the tabs so the tabs stay at the
  // top and are not pushed down.
  function placeTopAd(doc, width) {
    doc = doc || (typeof document !== "undefined" ? document : null);
    if (!doc) return;
    if (typeof width !== "number") {
      width = typeof window !== "undefined" ? window.innerWidth : 1200;
    }
    if (width > 700) return;
    var top = doc.querySelector('.ad-slot[data-ad-spot="top"]');
    var tabs = doc.querySelector("nav.tabs");
    if (!top || !tabs || !tabs.parentNode) return;
    if (top.previousElementSibling !== tabs) {
      tabs.parentNode.insertBefore(top, tabs.nextSibling);
    }
  }

  function updateConsentBar(doc, cfg, loc, storage) {
    if (!doc) return null;
    var bar = doc.getElementById(CONSENT_BAR_ID);
    if (!bar) return null;
    var show = needsConsentNotice(cfg, loc) && !hasConsent(storage);
    bar.hidden = !show;
    var button = doc.getElementById(CONSENT_BUTTON_ID);
    if (button && !button.__schAdsWired) {
      button.__schAdsWired = true;
      button.addEventListener("click", function () {
        saveConsent(storage);
        bar.hidden = true;
        if (canRunAds(cfg, loc)) activate(doc, cfg);
      });
    }
    return bar;
  }

  function init(doc, cfg, loc, storage) {
    doc = doc || (typeof document !== "undefined" ? document : null);
    if (!doc || doc.__schAdsInit) return;
    doc.__schAdsInit = true;
    cfg = cfg || configOf();
    loc = loc || locationOf();

    placeTopAd(doc);
    fillContactEmail(doc, cfg);
    updateConsentBar(doc, cfg, loc, storage);
    if (hasConsent(storage) && canRunAds(cfg, loc)) activate(doc, cfg);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () {
        init();
      });
    } else {
      init();
    }
  }

  return {
    CONSENT_KEY: CONSENT_KEY,
    CONSENT_BAR_ID: CONSENT_BAR_ID,
    CONSENT_BUTTON_ID: CONSENT_BUTTON_ID,
    SCRIPT_ID: SCRIPT_ID,
    SCRIPT_URL: SCRIPT_URL,
    AD_SPOTS: AD_SPOTS,
    isLocalHost: isLocalHost,
    publisherIdOf: publisherIdOf,
    contactEmailOf: contactEmailOf,
    canRunAds: canRunAds,
    needsConsentNotice: needsConsentNotice,
    hasConsent: hasConsent,
    saveConsent: saveConsent,
    unitAttributes: unitAttributes,
    activate: activate,
    fillContactEmail: fillContactEmail,
    placeTopAd: placeTopAd,
    updateConsentBar: updateConsentBar,
    init: init,
  };
});
