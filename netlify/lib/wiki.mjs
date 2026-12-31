// Weapon damage and armor weight classes from the Star Citizen Wiki API.
// Source: https://api.star-citizen.wiki/ (public, no token). Credit is shown
// on the Loadouts tab. Cached in memory for one day for the warm function.

export const BASE_URL = "https://api.star-citizen.wiki/api/v2/items";
export const USER_AGENT = "StarCitizenHelper/0.1 (website)";
export const ITEM_TYPES = ["WeaponGun", "WeaponPersonal", "Missile"];
export const WIKI_CACHE_TTL = 86400;
export const PAGE_SIZE = 200;
export const MAX_PAGES = 30;
export const ARMOR_CATEGORY = "fps-armor";
export const ARMOR_PAGE_SIZE = 500;

// Game weight classes and their damage reduction, Tyler's rule (2026-12-31).
export const WEIGHT_CLASS_REDUCTION = {
  "Flight suit / undersuit": 10,
  Light: 20,
  Medium: 30,
  Heavy: 40,
  "Super heavy / specialized": 50,
};

export const WEIGHT_CLASS_RANK = {
  "Flight suit / undersuit": 1,
  Light: 2,
  Medium: 3,
  Heavy: 4,
  "Super heavy / specialized": 5,
};

const store = (globalThis.__schWikiCache = globalThis.__schWikiCache || {
  data: null, // weapons: { fetched_at, records }
  lock: null,
  armor: null, // armor: { fetched_at, records }
  armorLock: null,
});

export class WikiError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = "WikiError";
    this.status = status;
  }
}

export function normalizeName(value) {
  return String(value == null ? "" : value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function dict(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function weaponRecord(item) {
  const uuid = String(item.uuid || "").trim();
  const name = String(item.name || "").trim();
  const vw = dict(item.vehicle_weapon);
  const pw = dict(item.personal_weapon);
  const missile = dict(item.missile);
  let damage = null;
  let dps = null;
  let weaponType = "";

  if (Object.keys(vw).length) {
    const d = dict(vw.damage);
    damage = num(d.alpha_total);
    dps = num(d.burst);
    if (dps === null) {
      const vec = dict(d.dps);
      const values = Object.values(vec)
        .map(num)
        .filter((v) => v !== null);
      dps = values.length ? values.reduce((a, b) => a + b, 0) : null;
    }
    weaponType = String(vw.type || "").trim();
  } else if (Object.keys(pw).length) {
    const d = dict(pw.damage);
    damage = num(d.alpha_total);
    dps = num(d.dps_total);
    weaponType = String(pw.type || "").trim();
  } else if (Object.keys(missile).length) {
    damage = num(missile.damage_total);
    weaponType = String(item.sub_type_label || item.type_label || "Missile").trim();
  }

  if (!weaponType) {
    weaponType = String(item.sub_type_label || item.type_label || "").trim();
  }

  return { uuid, name, weapon_type: weaponType, damage, dps };
}

export function buildIndex(records) {
  const byUuid = new Map();
  const byName = new Map();
  for (const record of records || []) {
    if (!record || typeof record !== "object") continue;
    const uuid = String(record.uuid || "").trim();
    if (uuid && !byUuid.has(uuid)) byUuid.set(uuid, record);
    const key = normalizeName(record.name);
    if (key && !byName.has(key)) byName.set(key, record);
  }
  return { by_uuid: byUuid, by_name: byName };
}

export function lookup(index, uuid, name) {
  if (!index) return null;
  const byUuid = index.by_uuid || new Map();
  const byName = index.by_name || new Map();
  const key = String(uuid || "").trim();
  if (key && byUuid.has(key)) return byUuid.get(key);
  const nameKey = normalizeName(name);
  if (nameKey && byName.has(nameKey)) return byName.get(nameKey);
  return null;
}

export function armorClass(item) {
  const itemType = String(item.type || "");
  const subType = String(item.sub_type || "");
  const className = String(item.class_name || "").toLowerCase();
  const tags = [].concat(item.tags || [], item.required_tags || []).map((x) => String(x).toLowerCase()).join(" ");
  const hay = tags + " " + className;
  const dr = dict(dict(item.suit_armor).damage_resistance);
  const impact = num(dr.impact);

  if (impact === 0.125 || hay.includes("superheavy") || hay.includes("super_heavy") || className.includes("specialized")) {
    return "Super heavy / specialized";
  }
  if (itemType === "Char_Armor_Undersuit") {
    if (subType === "Heavy" || hay.includes("heavy")) return "Heavy";
    return "Flight suit / undersuit";
  }
  if (hay.includes("heavy") || subType === "Heavy") return "Heavy";
  if (hay.includes("medium") || subType === "Medium") return "Medium";
  if (hay.includes("light") || subType === "Light" || subType === "LightArmor") return "Light";
  if (itemType === "Char_Armor_Backpack") return "";
  if (impact !== null) {
    if (impact >= 0.9) return "Flight suit / undersuit";
    if (impact <= 0.4) return "Heavy";
    if (impact <= 0.6) return "Medium";
    if (impact <= 0.8) return "Light";
  }
  return "";
}

export function armorRecord(item) {
  const cls = armorClass(item);
  return {
    uuid: String(item.uuid || "").trim(),
    name: String(item.name || "").trim(),
    weight_class: cls,
    damage_reduction: Object.prototype.hasOwnProperty.call(WEIGHT_CLASS_REDUCTION, cls) ? WEIGHT_CLASS_REDUCTION[cls] : null,
  };
}

async function getPage(filterKey, filterValue, page, pageSize) {
  const params = new URLSearchParams({
    ["filter[" + filterKey + "]"]: filterValue,
    "page[size]": String(pageSize),
    "page[number]": String(page),
  });
  const url = BASE_URL + "?" + params.toString();
  let response;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(40000),
    });
  } catch (err) {
    throw new WikiError("Could not reach the Star Citizen Wiki API.");
  }
  if (!response.ok) {
    throw new WikiError("Star Citizen Wiki API returned an error (HTTP " + response.status + ").", response.status);
  }
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("json")) {
    throw new WikiError("Star Citizen Wiki API sent a reply the app could not read.");
  }
  let payload;
  try {
    payload = await response.json();
  } catch (err) {
    throw new WikiError("Star Citizen Wiki API sent a reply the app could not read.");
  }
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.data)) {
    throw new WikiError("Star Citizen Wiki API sent an unexpected reply.");
  }
  const meta = dict(payload.meta);
  const lastPage = Math.max(1, Math.trunc(Number(meta.last_page) || 1));
  return { rows: payload.data, lastPage };
}

export async function fetchWeaponRecords() {
  const records = [];
  for (const itemType of ITEM_TYPES) {
    let page = 1;
    while (page <= MAX_PAGES) {
      const { rows, lastPage } = await getPage("type", itemType, page, PAGE_SIZE);
      for (const row of rows) {
        if (row && typeof row === "object") records.push(weaponRecord(row));
      }
      if (page >= lastPage) break;
      page += 1;
    }
  }
  return records;
}

export async function fetchArmorRecords() {
  const records = [];
  let page = 1;
  while (page <= MAX_PAGES) {
    const { rows, lastPage } = await getPage("category", ARMOR_CATEGORY, page, ARMOR_PAGE_SIZE);
    for (const row of rows) {
      if (row && typeof row === "object") records.push(armorRecord(row));
    }
    if (page >= lastPage) break;
    page += 1;
  }
  return records;
}

async function cachedStats(cacheKey, lockKey, fetchFn) {
  const now = Math.floor(Date.now() / 1000);
  if (store[lockKey]) return store[lockKey];
  store[lockKey] = (async () => {
    try {
      const saved = store[cacheKey];
      if (saved && now - Number(saved.fetched_at || 0) < WIKI_CACHE_TTL) {
        const out = buildIndex(saved.records);
        out.fetched_at = Number(saved.fetched_at);
        out.stale = false;
        out.error = null;
        return out;
      }
      let records;
      try {
        records = await fetchFn();
      } catch (err) {
        if (saved) {
          const out = buildIndex(saved.records);
          out.fetched_at = Number(saved.fetched_at || 0);
          out.stale = true;
          out.error = String(err.message || err);
          return out;
        }
        throw err;
      }
      store[cacheKey] = { fetched_at: now, records };
      const out = buildIndex(records);
      out.fetched_at = now;
      out.stale = false;
      out.error = null;
      return out;
    } finally {
      store[lockKey] = null;
    }
  })();
  return store[lockKey];
}

export async function weaponStats() {
  return cachedStats("data", "lock", fetchWeaponRecords);
}

export async function armorStats() {
  return cachedStats("armor", "armorLock", fetchArmorRecords);
}

export function rankByDps(rows) {
  const dpsValues = rows
    .map((row) => row.dps)
    .filter((v) => typeof v === "number" && v > 0);
  const rankMap = new Map();
  const unique = Array.from(new Set(dpsValues)).sort((a, b) => b - a);
  unique.forEach((value, i) => rankMap.set(value, i + 1));
  for (const row of rows) {
    row.dps_rank = typeof row.dps === "number" && row.dps > 0 ? rankMap.get(row.dps) || null : null;
  }
}
