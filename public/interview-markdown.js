(function () {
function escapeHtml(text) { const el = document.createElement("div"); el.textContent = text; return el.innerHTML; }
function inline(text) {
  const codes = [];
  const held = text.replace(/`([^`]+)`/g, (_, code) => {
    codes.push(code);
    return `${codes.length - 1}`;
  });
  return escapeHtml(held)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,:;]|$)/g, "$1<em>$2</em>")
    .replace(/(\d+)/g, (_, i) => `<code>${escapeHtml(codes[Number(i)])}</code>`);
}

const LIST_RE = /^(\s*)([*-]|\d+\.)\s+(.*)$/;

function tableCells(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

function renderList(items) {
  let html = "";
  const stack = [];
  for (const item of items) {
    while (stack.length && item.indent < stack[stack.length - 1].indent) {
      html += `</li></${stack.pop().tag}>`;
    }
    const top = stack[stack.length - 1];
    if (!top || item.indent > top.indent) {
      const tag = item.ordered ? "ol" : "ul";
      html += `<${tag}><li>${inline(item.text)}`;
      stack.push({ indent: item.indent, tag });
    } else {
      html += `</li><li>${inline(item.text)}`;
    }
  }
  while (stack.length) html += `</li></${stack.pop().tag}>`;
  return html;
}

function renderMarkdown(md) {
  const lines = md.split("\n");
  let html = "";
  let i = 0;
  const startsBlock = (k) =>
    LIST_RE.test(lines[k]) || lines[k].startsWith("|") || lines[k].trimStart().startsWith("```");
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
    } else if (line.trimStart().startsWith("```")) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) code.push(lines[i++]);
      i++;
      html += `<pre class="md-code"><code>${escapeHtml(code.join("\n"))}</code></pre>`;
    } else if (line.startsWith("|") && i + 1 < lines.length && /^\|[\s:|-]+\|?$/.test(lines[i + 1])) {
      const head = tableCells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) rows.push(tableCells(lines[i++]));
      html +=
        '<div class="md-table"><table><thead><tr>' +
        head.map((c) => `<th>${inline(c)}</th>`).join("") +
        "</tr></thead><tbody>" +
        rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("") +
        "</tbody></table></div>";
    } else if (LIST_RE.test(line)) {
      const items = [];
      while (i < lines.length && lines[i].trim()) {
        const m = lines[i].match(LIST_RE);
        if (m) items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), text: m[3] });
        else if (/^\s/.test(lines[i]) && items.length) items[items.length - 1].text += " " + lines[i].trim();
        else break;
        i++;
      }
      html += renderList(items);
    } else {
      const text = [];
      while (i < lines.length && lines[i].trim() && (!startsBlock(i) || !text.length)) text.push(lines[i++].trim());
      html += `<p>${inline(text.join(" "))}</p>`;
    }
  }
  return html;
}


window.InterviewMarkdown = { render: renderMarkdown, inline };
})();
