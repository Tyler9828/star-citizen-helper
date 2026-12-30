// Tests for the ad, consent and contact helpers in web/ads.js and the static
// ad files. No browser, no network and no publisher ID needed.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const SchAds = require("../web/ads.js");

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, "..", "web");
const read = (name) => readFileSync(join(WEB, name), "utf8");

const PUBLIC = { hostname: "star-citizen-helper.netlify.app", protocol: "https:" };
const GOOD_ID = "ca-pub-1234567890123456";

test("publisher ID must be a real ca-pub number, not the placeholder", () => {
  assert.equal(SchAds.publisherIdOf({ adsPublisherId: GOOD_ID }), GOOD_ID);
  assert.equal(SchAds.publisherIdOf({ adsPublisherId: "  ca-pub-1234567890  " }), "ca-pub-1234567890");
  assert.equal(SchAds.publisherIdOf({ adsPublisherId: "" }), "");
  assert.equal(SchAds.publisherIdOf({ adsPublisherId: "ca-pub-XXXXXXXXXXXXXXXX" }), "");
  assert.equal(SchAds.publisherIdOf({ adsPublisherId: "pub-1234567890123456" }), "");
  assert.equal(SchAds.publisherIdOf({ adsPublisherId: "ca-pub-123" }), "");
  assert.equal(SchAds.publisherIdOf({}), "");
});

test("contact email is only used when it looks like an email", () => {
  assert.equal(SchAds.contactEmailOf({ contactEmail: "tyler@example.com" }), "tyler@example.com");
  assert.equal(SchAds.contactEmailOf({ contactEmail: "  a@b.co " }), "a@b.co");
  assert.equal(SchAds.contactEmailOf({ contactEmail: "" }), "");
  assert.equal(SchAds.contactEmailOf({ contactEmail: "not an email" }), "");
});

test("ads run only when enabled, with a valid ID, on the public site", () => {
  const on = { adsEnabled: true, adsPublisherId: GOOD_ID };
  assert.equal(SchAds.canRunAds(on, PUBLIC), true);
  assert.equal(SchAds.canRunAds(on, { hostname: "localhost", protocol: "http:" }), false);
  assert.equal(SchAds.canRunAds(on, { hostname: "127.0.0.1", protocol: "http:" }), false);
  assert.equal(SchAds.canRunAds(on, { hostname: "::1", protocol: "http:" }), false);
  assert.equal(SchAds.canRunAds(on, { hostname: "", protocol: "file:" }), false);
  assert.equal(SchAds.canRunAds({ adsEnabled: true, adsPublisherId: "" }, PUBLIC), false);
  assert.equal(SchAds.canRunAds({ adsEnabled: true, adsPublisherId: "ca-pub-XXXXXXXXXXXXXXXX" }, PUBLIC), false);
  assert.equal(SchAds.canRunAds({ adsEnabled: false, adsPublisherId: GOOD_ID }, PUBLIC), false);
});

test("consent notice shows on the public site even before an ID is set", () => {
  assert.equal(SchAds.needsConsentNotice({ adsEnabled: true, adsPublisherId: "" }, PUBLIC), true);
  assert.equal(SchAds.needsConsentNotice({ adsEnabled: false, adsPublisherId: GOOD_ID }, PUBLIC), false);
  assert.equal(
    SchAds.needsConsentNotice({ adsEnabled: true, adsPublisherId: GOOD_ID }, { hostname: "localhost", protocol: "http:" }),
    false
  );
});

test("consent is saved and read from browser storage", () => {
  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
  assert.equal(SchAds.hasConsent(storage), false);
  assert.equal(SchAds.saveConsent(storage), true);
  assert.equal(map.get(SchAds.CONSENT_KEY), "accepted");
  assert.equal(SchAds.hasConsent(storage), true);
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal(SchAds.hasConsent(broken), false);
  assert.equal(SchAds.saveConsent(broken), false);
});

test("unit attributes use the publisher ID and optional slot", () => {
  const noSlot = SchAds.unitAttributes({ adsPublisherId: GOOD_ID, adSlots: { top: "" } }, "top");
  assert.equal(noSlot["data-ad-client"], GOOD_ID);
  assert.equal(noSlot["data-ad-format"], "auto");
  assert.equal(noSlot["data-full-width-responsive"], "true");
  assert.equal("data-ad-slot" in noSlot, false);

  const withSlot = SchAds.unitAttributes({ adsPublisherId: GOOD_ID, adSlots: { top: "1234567890" } }, "top");
  assert.equal(withSlot["data-ad-slot"], "1234567890");

  const badSlot = SchAds.unitAttributes({ adsPublisherId: GOOD_ID, adSlots: { top: "abc" } }, "top");
  assert.equal("data-ad-slot" in badSlot, false);
});

// Small fake page for the DOM helpers.
function node(tag, attrs = {}, hidden = false) {
  const n = {
    tagName: tag.toUpperCase(),
    attrs: { ...attrs },
    children: [],
    parentNode: null,
    hidden,
    style: {},
    className: "",
    listeners: {},
    classList: {
      set: new Set(),
      add(c) { this.set.add(c); },
      contains(c) { return this.set.has(c); },
    },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    appendChild(c) {
      if (c.parentNode) {
        const i = c.parentNode.children.indexOf(c);
        if (i >= 0) c.parentNode.children.splice(i, 1);
      }
      this.children.push(c);
      c.parentNode = this;
      return c;
    },
    insertBefore(newNode, ref) {
      if (newNode.parentNode) {
        const old = newNode.parentNode.children;
        const i = old.indexOf(newNode);
        if (i >= 0) old.splice(i, 1);
      }
      const i = this.children.indexOf(ref);
      if (i === -1) this.children.push(newNode);
      else this.children.splice(i, 0, newNode);
      newNode.parentNode = this;
      return newNode;
    },
    removeChild(c) {
      const i = this.children.indexOf(c);
      if (i >= 0) this.children.splice(i, 1);
      c.parentNode = null;
    },
    get firstChild() { return this.children[0] || null; },
    get textContent() { return this.children.map((c) => c.textContent).join(""); },
    set textContent(v) {
      for (const c of this.children) c.parentNode = null;
      this.children = [];
      const value = String(v);
      if (value) {
        const text = { nodeType: 3, textContent: value, parentNode: this, children: [] };
        this.children.push(text);
      }
    },
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    click() { (this.listeners.click || []).forEach((fn) => fn()); },
    querySelector(sel) {
      if (sel === "ins.adsbygoogle") {
        return this.children.find((c) => c.tagName === "INS" && c.className === "adsbygoogle") || null;
      }
      return null;
    },
  };
  return n;
}

function makeDoc({ spots = ["top", "inContent", "bottom"], withBar = true, contactCount = 0 } = {}) {
  const doc = node("document");
  doc.__schAdsInit = false;
  doc.head = node("head");
  doc.createElement = (tag) => node(tag);

  const header = node("header");
  const nav = node("nav", { class: "tabs" });
  const topSlot = node("div", { class: "ad-slot ad-slot-top", "data-ad-spot": "top" }, true);
  header.appendChild(topSlot);
  header.appendChild(nav);

  const slots = spots.map((spot) => (spot === "top" ? topSlot : node("div", { class: "ad-slot", "data-ad-spot": spot }, true)));

  const bar = node("div", { id: SchAds.CONSENT_BAR_ID }, true);
  const accept = node("button", { id: SchAds.CONSENT_BUTTON_ID });
  bar.appendChild(accept);

  const emailNodes = Array.from({ length: contactCount }, () => {
    const s = node("span", { "data-contact-email": "" });
    s.textContent = "Email address coming soon.";
    return s;
  });

  doc.querySelectorAll = (sel) => {
    if (sel === ".ad-slot[data-ad-spot]") return slots;
    if (sel === "[data-contact-email]") return emailNodes;
    return [];
  };
  doc.querySelector = (sel) => {
    if (sel === '.ad-slot[data-ad-spot="top"]') return topSlot;
    if (sel === "nav.tabs") return nav;
    return null;
  };
  doc.getElementById = (id) => {
    if (id === SchAds.SCRIPT_ID) {
      return doc.head.children.find((c) => c.id === SchAds.SCRIPT_ID || c.attrs.id === SchAds.SCRIPT_ID) || null;
    }
    if (id === SchAds.CONSENT_BAR_ID && withBar) return bar;
    if (id === SchAds.CONSENT_BUTTON_ID && withBar) return accept;
    return null;
  };
  return { doc, header, nav, topSlot, slots, bar, accept, emailNodes };
}

function storage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test("with no publisher ID there is no ad markup, no script and the bar waits", () => {
  const { doc, bar, accept, slots } = makeDoc();
  const cfg = { adsEnabled: true, adsPublisherId: "", adSlots: {}, contactEmail: "" };
  const store = storage();
  global.window = { innerWidth: 1200, adsbygoogle: [] };
  try {
    SchAds.init(doc, cfg, PUBLIC, store);
    assert.equal(bar.hidden, false);
    assert.equal(doc.head.children.length, 0);
    assert.equal(global.window.adsbygoogle.length, 0);
    assert.ok(slots.every((s) => s.hidden && s.children.length === 0));
    accept.click();
    assert.equal(bar.hidden, true);
    assert.equal(store.getItem(SchAds.CONSENT_KEY), "accepted");
    assert.equal(doc.head.children.length, 0);
    assert.ok(slots.every((s) => s.hidden && s.children.length === 0));
  } finally {
    delete global.window;
  }
});

test("with a publisher ID ads load only after Accept, then all spots fill", () => {
  const { doc, bar, accept, slots } = makeDoc();
  const cfg = { adsEnabled: true, adsPublisherId: GOOD_ID, adSlots: { top: "1112223334", inContent: "", bottom: "" }, contactEmail: "" };
  const store = storage();
  global.window = { innerWidth: 1200, adsbygoogle: [] };
  try {
    SchAds.init(doc, cfg, PUBLIC, store);
    assert.equal(bar.hidden, false);
    assert.equal(doc.head.children.length, 0);
    assert.ok(slots.every((s) => s.hidden && s.children.length === 0));

    accept.click();
    assert.equal(bar.hidden, true);
    assert.equal(store.getItem(SchAds.CONSENT_KEY), "accepted");
    assert.equal(doc.head.children.length, 1);
    const script = doc.head.children[0];
    assert.equal(script.id, SchAds.SCRIPT_ID);
    assert.ok(script.src.includes("adsbygoogle.js"));
    assert.ok(script.src.includes(encodeURIComponent(GOOD_ID)));
    assert.equal(global.window.adsbygoogle.length, 3);
    for (const slot of slots) {
      assert.equal(slot.hidden, false);
      const ins = slot.querySelector("ins.adsbygoogle");
      assert.ok(ins);
      assert.equal(ins.getAttribute("data-ad-client"), GOOD_ID);
      assert.equal(ins.getAttribute("data-ad-format"), "auto");
      assert.equal(ins.getAttribute("data-full-width-responsive"), "true");
    }
    assert.equal(slots[0].querySelector("ins.adsbygoogle").getAttribute("data-ad-slot"), "1112223334");
    assert.equal(slots[1].querySelector("ins.adsbygoogle").getAttribute("data-ad-slot"), null);
  } finally {
    delete global.window;
  }
});

test("a saved Accept loads ads at once without the bar", () => {
  const { doc, bar, slots } = makeDoc();
  const cfg = { adsEnabled: true, adsPublisherId: GOOD_ID, adSlots: {}, contactEmail: "" };
  const store = storage({ [SchAds.CONSENT_KEY]: "accepted" });
  global.window = { innerWidth: 1200, adsbygoogle: [] };
  try {
    SchAds.init(doc, cfg, PUBLIC, store);
    assert.equal(bar.hidden, true);
    assert.equal(doc.head.children.length, 1);
    assert.ok(slots.every((s) => !s.hidden && s.querySelector("ins.adsbygoogle")));
  } finally {
    delete global.window;
  }
});

test("local app never shows the bar and never loads ads", () => {
  const { doc, bar, slots } = makeDoc();
  const cfg = { adsEnabled: true, adsPublisherId: GOOD_ID, adSlots: {}, contactEmail: "" };
  const store = storage({ [SchAds.CONSENT_KEY]: "accepted" });
  global.window = { innerWidth: 1200, adsbygoogle: [] };
  try {
    SchAds.init(doc, cfg, { hostname: "localhost", protocol: "http:" }, store);
    assert.equal(bar.hidden, true);
    assert.equal(doc.head.children.length, 0);
    assert.equal(global.window.adsbygoogle.length, 0);
    assert.ok(slots.every((s) => s.hidden && s.children.length === 0));
  } finally {
    delete global.window;
  }
});

test("contact email fills a mailto link or a coming soon note", () => {
  const { doc, emailNodes } = makeDoc({ contactCount: 1 });
  SchAds.fillContactEmail(doc, { contactEmail: "" });
  assert.equal(emailNodes[0].textContent, "Email address coming soon.");
  assert.equal(emailNodes[0].children.filter((c) => c.tagName === "A").length, 0);

  SchAds.fillContactEmail(doc, { contactEmail: "tyler@example.com" });
  assert.equal(emailNodes[0].textContent, "tyler@example.com");
  const link = emailNodes[0].children.find((c) => c.tagName === "A");
  assert.ok(link);
  assert.equal(link.href, "mailto:tyler@example.com");
  assert.equal(link.textContent, "tyler@example.com");
});

test("top ad moves after the tabs on a phone width and stays put on desktop", () => {
  const narrow = makeDoc();
  SchAds.placeTopAd(narrow.doc, 500);
  assert.equal(narrow.header.children[0], narrow.nav);
  assert.equal(narrow.header.children[1], narrow.topSlot);

  const wide = makeDoc();
  SchAds.placeTopAd(wide.doc, 1200);
  assert.equal(wide.header.children[0], wide.topSlot);
  assert.equal(wide.header.children[1], wide.nav);
});

test("config file has ads off by default and empty contact", () => {
  const src = read("config.js");
  assert.ok(src.includes("window.SCH_CONFIG"));
  assert.match(src, /adsEnabled:\s*true/);
  assert.match(src, /adsPublisherId:\s*""/);
  assert.match(src, /contactEmail:\s*""/);
  assert.ok(src.includes("ca-pub-"));
});

test("main page has hidden ad spots, hidden consent bar and no Google scripts", () => {
  const html = read("index.html");
  const spots = html.match(/data-ad-spot="[^"]+"/g) || [];
  assert.ok(spots.includes('data-ad-spot="top"'));
  assert.ok(spots.includes('data-ad-spot="bottom"'));
  assert.ok(spots.filter((s) => s === 'data-ad-spot="inContent"').length >= 1);
  for (const tag of html.match(/<div class="ad-slot[^>]*>/g) || []) {
    assert.ok(tag.includes("hidden"), "ad slot must start hidden: " + tag);
  }
  assert.match(html, /id="consent-bar"[^>]*hidden/);
  assert.match(html, /id="consent-accept"/);
  assert.ok(html.includes("/privacy.html"));
  assert.ok(html.includes("/about.html"));
  assert.ok(html.includes('/config.js'));
  assert.ok(html.includes('/ads.js'));
  assert.match(html, /<meta name="description"/);
  assert.match(html, /<link rel="canonical"/);
  assert.ok(!/googlesyndication|adsbygoogle/i.test(html), "main page must not contain AdSense code");
  assert.ok(!/adsbygoogle\.js/i.test(read("ads.js").replace(/SCRIPT_URL = "[^"]+"/, "")), "script URL only in config");
});

test("privacy, about, ads.txt, sitemap and robots files are ready", () => {
  const privacy = read("privacy.html");
  for (const phrase of ["Google AdSense", "cookies", "https://adssettings.google.com/", "aboutads.info", "opt out", "IP address", "/about.html#contact"]) {
    assert.ok(privacy.includes(phrase), "privacy page missing: " + phrase);
  }
  assert.ok(privacy.includes('/config.js') && privacy.includes('/ads.js'));

  const about = read("about.html");
  for (const phrase of ["UEX", "Star Citizen Wiki", "not affiliated", 'id="contact"', "data-contact-email", "/privacy.html"]) {
    assert.ok(about.includes(phrase), "about page missing: " + phrase);
  }
  assert.ok(about.includes('/config.js') && about.includes('/ads.js'));

  const adsTxt = read("ads.txt").trim().split(/\r?\n/);
  assert.equal(adsTxt.length, 1);
  assert.equal(adsTxt[0], "google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0");

  const sitemap = read("sitemap.xml");
  assert.ok(sitemap.includes("https://star-citizen-helper.netlify.app/</loc>"));
  assert.ok(sitemap.includes("https://star-citizen-helper.netlify.app/about.html</loc>"));
  assert.ok(sitemap.includes("https://star-citizen-helper.netlify.app/privacy.html</loc>"));

  const robots = read("robots.txt");
  assert.ok(robots.includes("Sitemap: https://star-citizen-helper.netlify.app/sitemap.xml"));
});
