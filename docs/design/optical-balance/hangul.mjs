// The five tables on pp. 22–24. Preserve their rows, captions and printing order.
const controls = `<div class="modes" role="group" aria-label="외곽 도해 표시">
<button data-mode="both" aria-pressed="true">겹쳐 보기</button>
<button data-mode="letter" aria-pressed="false">글자만</button>
<button data-mode="outline" aria-pressed="false">외곽만</button>
</div>`;

// On p. 23 the same letters change proportions from cell to cell.
function variants(row, final) {
  const [w,h] = [
    [[22,29],[21,22]], [[37,22],[34,15]], [[22,17],[21,14]],
    [null,[32,13]], [null,[33,15]]
  ][row][+final];
  const corner = row === 0 ? "M4 4H36Q34 24 5 36" : "M3 4H36V36";
  return `<svg viewBox="0 0 144 36" role="img" aria-label="ㄱ ㅅ ㅇ" fill="none" stroke="#202227" stroke-width="3.5">
    <g transform="translate(0 ${18-h/2}) scale(1 ${h/40})">
    <path transform="translate(${24-w/2} 0) scale(${w/40} 1)" d="${corner}" vector-effect="non-scaling-stroke"/>
    <path transform="translate(${72-w/2} 0) scale(${w/40} 1)" d="M20 2Q19 24 1 36M19 13Q24 31 39 36" vector-effect="non-scaling-stroke"/>
    <ellipse cx="120" cy="20" rx="${w*.42}" ry="16" vector-effect="non-scaling-stroke"/></g></svg>`;
}

export function table(block, inline, read) {
  const [cols, , ...rows] = block.split("\n").map(line => line.split("|").slice(1, -1).map(c => c.trim()));
  const outlines = cols[0] === "도해";
  const head = cols.map(c => `<th scope="col">${inline(c)}</th>`).join("");
  const body = rows.map((cells, i) => {
    if (cells.length !== cols.length) throw Error("Uneven row " + cells);
    if (!outlines) {
      const data = cells.slice(1).map((cell, j) =>
        `<td>${cell === "ㄱ ㅅ ㅇ" ? variants(i, j === 2) : inline(cell)}</td>`);
      return `<tr><th scope="row">${inline(cells[0])}</th>${data.join("")}</tr>`;
    }
    const [, alt, key] = cells[0].match(/^!\[(.+)\]\(figures\/hangul\/([a-z]+)\.svg\)$/);
    const svg = read("figures/hangul/" + key + ".svg").trim();
    const [shape, variant] = inline(cells[1]).split("(");
    return `<tr>
<td class="sample">${svg}</td>
<th scope="row">${shape}${variant ? "<span>("+variant+"</span>" : ""}</th>
<td>${inline(cells[2])}</td><td class="examples">${inline(cells[3])}</td>
<td class="grouping">${inline(cells[4])}</td>
<td><button type="button" data-save="hangul-${key}" aria-label="${inline(alt)} SVG 저장">↓ SVG</button></td>
</tr>`;
  });
  return `${outlines ? controls : ""}<table><thead><tr>${head}${outlines ? '<th scope="col">저장</th>' : ""}</tr></thead><tbody>${body.join("\n")}</tbody></table>`;
}
