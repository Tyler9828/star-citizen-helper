/* Pure sort helpers for the page. Plain JavaScript, no build step.
   Shared by the local app and the website, and tested in tests-js/. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SchSort = api;
})(typeof self !== "undefined" ? self : (typeof globalThis !== "undefined" ? globalThis : this), function () {
  "use strict";

  function compareText(a, b) {
    const an = String(a == null ? "" : a).toLowerCase();
    const bn = String(b == null ? "" : b).toLowerCase();
    if (an < bn) return -1;
    if (an > bn) return 1;
    return 0;
  }

  function isMissing(value) {
    if (value === null || value === undefined) return true;
    if (typeof value === "number" && !isFinite(value)) return true;
    return false;
  }

  // Sort a list of ships A to Z by the name shown to the user, ignoring case.
  function sortShipsByName(items, getName) {
    const get = getName || ((item) => item && item.name_full);
    return (items || []).slice().sort((a, b) => compareText(get(a), get(b)));
  }

  // Clicking the same column again reverses the order.
  function nextSort(current, key, firstDir) {
    const now = current || {};
    if (now.key === key) {
      return { key: key, dir: now.dir === "desc" ? "asc" : "desc" };
    }
    return { key: key, dir: firstDir === "desc" ? "desc" : "asc" };
  }

  // columns: [{key, type: "text" | "number", get(row), firstDir}]
  // Missing values (null or not a number) stay at the bottom.
  function sortRows(rows, columns, sort) {
    const list = (rows || []).slice();
    const cols = columns || [];
    if (!cols.length) return list;
    const col = cols.find((c) => c.key === (sort && sort.key)) || cols[0];
    const dir = sort && sort.dir === "desc" ? -1 : 1;
    const get = col.get || ((row) => row[col.key]);
    const keyed = list.map((row, index) => ({ row: row, index: index, value: get(row) }));
    keyed.sort((a, b) => {
      const aMissing = isMissing(a.value);
      const bMissing = isMissing(b.value);
      if (aMissing && bMissing) return a.index - b.index;
      if (aMissing) return 1;
      if (bMissing) return -1;
      let cmp;
      if (col.type === "number") {
        const av = Number(a.value);
        const bv = Number(b.value);
        cmp = av < bv ? -1 : av > bv ? 1 : 0;
      } else {
        cmp = compareText(a.value, b.value);
      }
      if (cmp === 0) return a.index - b.index;
      return cmp * dir;
    });
    return keyed.map((x) => x.row);
  }

  return {
    compareText: compareText,
    sortShipsByName: sortShipsByName,
    nextSort: nextSort,
    sortRows: sortRows,
  };
});
