// A submission heatmap laid out like LeetCode's: one block of week columns per month
// (Sunday at the top), a gap between months and the month's name under its block.
// Usage: LeetCodeHeatmap.render(holder, { counts: Map("YYYY-MM-DD" → n), start, end, unit })
(function () {
  const DAY_MS = 86400000;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const CELL = 10;
  const GAP = 3;
  const MONTH_GAP = 9;
  const LABEL_H = 20;

  function toTime(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  }

  function toIso(t) {
    return new Date(t).toISOString().slice(0, 10);
  }

  // Five shades: none, then four greens (darker = fewer).
  function level(n) {
    if (n <= 0) return 0;
    if (n <= 2) return 1;
    if (n <= 5) return 2;
    if (n <= 9) return 3;
    return 4;
  }

  function render(holder, { counts, start, end, unit = "submission" }) {
    const months = [];
    for (let t = toTime(start); t <= toTime(end); t += DAY_MS) {
      const d = new Date(t);
      const key = d.getUTCFullYear() * 12 + d.getUTCMonth();
      let block = months[months.length - 1];
      if (!block || block.key !== key) {
        block = { key, month: d.getUTCMonth(), year: d.getUTCFullYear(), days: [] };
        months.push(block);
      }
      block.days.push(t);
    }

    const cells = [];
    const labels = [];
    let x = 0;
    for (const block of months) {
      const firstDow = new Date(block.days[0]).getUTCDay();
      let cols = 0;
      block.days.forEach((t, i) => {
        const pos = i + firstDow;
        const col = Math.floor(pos / 7);
        const row = pos % 7;
        cols = Math.max(cols, col + 1);
        const d = new Date(t);
        const n = counts.get(toIso(t)) || 0;
        const when = `${MONTHS[block.month]} ${d.getUTCDate()}, ${block.year}`;
        cells.push(
          `<rect class="hm-l${level(n)}" x="${x + col * (CELL + GAP)}" y="${row * (CELL + GAP)}" width="${CELL}" height="${CELL}" rx="2">` +
            `<title>${n} ${unit}${n === 1 ? "" : "s"} on ${when}</title></rect>`
        );
      });
      const width = cols * (CELL + GAP) - GAP;
      // A month cut down to one column (the first days of the range) gets no name, as on LeetCode.
      if (cols >= 2) {
        labels.push(`<text x="${x + width / 2}" y="${7 * (CELL + GAP) + 13}" text-anchor="middle">${MONTHS[block.month]}</text>`);
      }
      x += width + MONTH_GAP;
    }
    const width = Math.max(x - MONTH_GAP, 1);
    const height = 7 * (CELL + GAP) - GAP + LABEL_H;
    holder.innerHTML =
      `<svg class="hm" viewBox="0 0 ${width} ${height}" role="img" aria-label="${unit} calendar from ${start} to ${end}">` +
      cells.join("") +
      labels.join("") +
      "</svg>";
  }

  window.LeetCodeHeatmap = { render, toIso };
})();
