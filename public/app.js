const state = {
  boardId: null,
  token: null,
  payload: null,
};

const els = {
  boardName: document.getElementById("boardName"),
  planQuota: document.getElementById("planQuota"),
  quotaBanner: document.getElementById("quotaBanner"),
  rebalanceCount: document.getElementById("rebalanceCount"),
  kpiMembers: document.getElementById("kpiMembers"),
  kpiAvg: document.getElementById("kpiAvg"),
  kpiOver: document.getElementById("kpiOver"),
  kpiBal: document.getElementById("kpiBal"),
  matrixHead: document.getElementById("matrixHead"),
  matrixBody: document.getElementById("matrixBody"),
  drawerBackdrop: document.getElementById("drawerBackdrop"),
  drawerTitle: document.getElementById("drawerTitle"),
  drawerContent: document.getElementById("drawerContent"),
  drawerClose: document.getElementById("drawerClose"),
  btnRebalance: document.getElementById("btnRebalance"),
  btnSettings: document.getElementById("btnSettings"),
  btnCsv: document.getElementById("btnCsv"),
};

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function authHeaders() {
  const headers = { "Content-Type": "application/json" };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  } else {
    headers["x-demo-mode"] = "true";
  }
  return headers;
}

async function initMondayContext() {
  const params = new URLSearchParams(window.location.search);
  state.boardId = params.get("boardId") || "demo-board";

  if (typeof window.mondaySdk === "function") {
    try {
      const monday = window.mondaySdk();
      const [ctx, tokenRes] = await Promise.all([monday.get("context"), monday.get("sessionToken")]);
      if (ctx?.data?.boardId) state.boardId = String(ctx.data.boardId);
      if (tokenRes?.data) state.token = tokenRes.data;
    } catch {
      // Fallback to local/demo context
    }
  }
}

async function loadCapacity() {
  const res = await fetch(`/api/boards/${encodeURIComponent(state.boardId)}/capacity`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: "Failed to load capacity." }));
    els.quotaBanner.textContent = err.quota?.message || err.message || "Unable to load capacity.";
    els.quotaBanner.classList.add("visible");
    return;
  }
  state.payload = await res.json();
  render();
}

function render() {
  const { board, plan, quota, matrix, suggestions } = state.payload;
  els.boardName.textContent = board.name;
  const maxLabel = quota.members.maxMembers === null ? "∞" : quota.members.maxMembers;
  els.planQuota.innerHTML = `Plan: <strong>${esc(plan.name)}</strong> · ${quota.members.visibleCount}/${maxLabel} members`;

  if (quota.members.message) {
    els.quotaBanner.textContent = quota.members.message;
    els.quotaBanner.classList.add("visible");
  } else {
    els.quotaBanner.classList.remove("visible");
  }

  els.rebalanceCount.textContent = String(suggestions.length);
  els.kpiMembers.textContent = String(matrix.summary.totalMembers);
  els.kpiAvg.textContent = `${matrix.summary.avgUtilizationPct}%`;
  els.kpiOver.textContent = String(matrix.summary.overloadedCells);
  els.kpiBal.textContent = String(matrix.summary.balancedCells);

  els.matrixHead.innerHTML = `<tr><th>Team Member</th>${matrix.weeks
    .map((w) => `<th>${esc(w.label)}</th>`)
    .join("")}</tr>`;

  els.matrixBody.innerHTML = matrix.rows
    .map((row) => {
      const cellsHtml = matrix.weeks
        .map((w) => {
          const c = row.cells[w.key];
          const pctLabel = c.utilizationPct === null ? "∞%" : `${c.utilizationPct}%`;
          const ptoTag = c.ptoHours > 0 ? ` · -${c.ptoHours}h PTO` : "";
          return `<td>
            <div class="cap-cell ${esc(c.status)}" data-member="${esc(row.memberId)}" data-week="${esc(w.key)}">
              <div class="cap-top"><span>${pctLabel}</span><span>${c.assignedHours}h / ${c.availableHours}h</span></div>
              <div class="cap-sub">${c.items.length} task(s)${ptoTag}</div>
            </div>
          </td>`;
        })
        .join("");

      return `<tr>
        <td>
          <div class="member-cell">
            <span class="avatar" style="background:${esc(row.color)}">${esc(row.initials)}</span>
            <div>
              <div class="member-name">${esc(row.name)}</div>
              <div class="member-meta">${esc(row.role)} · ${row.weeklyHours}h/wk</div>
            </div>
          </div>
        </td>
        ${cellsHtml}
      </tr>`;
    })
    .join("");

  els.matrixBody.querySelectorAll(".cap-cell").forEach((el) => {
    el.addEventListener("click", () => {
      openCellDetail(el.dataset.member, el.dataset.week);
    });
  });
}

function openDrawer(title, html) {
  els.drawerTitle.textContent = title;
  els.drawerContent.innerHTML = html;
  els.drawerBackdrop.classList.add("open");
}

function closeDrawer() {
  els.drawerBackdrop.classList.remove("open");
}

function openCellDetail(memberId, weekKey) {
  const row = state.payload.matrix.rows.find((r) => r.memberId === memberId);
  const cell = row?.cells[weekKey];
  if (!row || !cell) return;
  const itemsHtml = cell.items.length
    ? cell.items
        .map(
          (it) => `<div class="list-item">
            <strong>${esc(it.itemName)}</strong>
            <div style="font-size:12px;color:var(--text-muted);margin-top:4px">
              ${it.hoursInWeek}h this week (total ${it.totalEffort}h) · ${esc(it.status)}
            </div>
          </div>`
        )
        .join("")
    : '<p style="color:var(--text-muted)">No items assigned in this week.</p>';

  openDrawer(
    `${row.name} — ${weekKey}`,
    `<p style="margin-top:0;color:var(--text-muted)">Assigned: <strong>${cell.assignedHours}h</strong> / Available: <strong>${cell.availableHours}h</strong> (PTO: ${cell.ptoHours}h)</p>${itemsHtml}`
  );
}

function openRebalanceDrawer() {
  const { suggestions } = state.payload;
  if (!suggestions.length) {
    openDrawer("Rebalance Suggestions", '<p style="color:var(--text-muted)">No overloaded weeks found. Your team is balanced.</p>');
    return;
  }
  const html = suggestions
    .map(
      (s) => `<div class="list-item">
        <strong>${esc(s.itemName)}</strong> (${s.hoursInWeek}h in ${esc(s.weekKey)})
        <div style="font-size:12.5px;color:var(--text-muted);margin:4px 0 8px">
          Move from <strong>${esc(s.fromMemberName)}</strong> → <strong>${esc(s.toMemberName)}</strong><br/>
          ${esc(s.reason)}
        </div>
        <button class="btn btn-primary" data-rebal-item="${esc(s.itemId)}" data-rebal-to="${esc(s.toMemberId)}">
          Reassign &amp; Recalculate
        </button>
      </div>`
    )
    .join("");
  openDrawer("Rebalance Suggestions", html);

  els.drawerContent.querySelectorAll("[data-rebal-item]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await fetch(`/api/boards/${encodeURIComponent(state.boardId)}/rebalance`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          itemId: btn.dataset.rebalItem,
          toMemberId: btn.dataset.rebalTo,
        }),
      });
      closeDrawer();
      await loadCapacity();
    });
  });
}

function openSettingsDrawer() {
  const { matrix } = state.payload;
  const memberOptions = matrix.rows
    .map((r) => `<option value="${esc(r.memberId)}">${esc(r.name)} (${r.weeklyHours}h/wk)</option>`)
    .join("");

  const html = `
    <form id="memberForm" class="list-item">
      <h4 style="margin:0 0 10px">Update Member Weekly Capacity</h4>
      <div class="field"><label>Member</label><select name="memberId">${memberOptions}</select></div>
      <div class="field"><label>Weekly Hours</label><input name="weeklyHours" type="number" min="0" max="80" value="32" required /></div>
      <button class="btn btn-primary" type="submit">Save Capacity</button>
    </form>
    <form id="ptoForm" class="list-item">
      <h4 style="margin:0 0 10px">Add PTO / Holiday</h4>
      <div class="field"><label>Member</label><select name="memberId">${memberOptions}</select></div>
      <div class="field"><label>Date</label><input name="date" type="date" required /></div>
      <div class="field"><label>Hours Off</label><input name="hours" type="number" min="1" max="40" value="8" required /></div>
      <div class="field"><label>Reason</label><input name="reason" type="text" value="Annual Leave" /></div>
      <button class="btn btn-primary" type="submit">Add PTO</button>
    </form>
  `;
  openDrawer("Team Capacity & PTO", html);

  document.getElementById("memberForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await fetch(
      `/api/boards/${encodeURIComponent(state.boardId)}/settings/members/${encodeURIComponent(fd.get("memberId"))}`,
      {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ weeklyHours: Number(fd.get("weeklyHours")) }),
      }
    );
    closeDrawer();
    await loadCapacity();
  });

  document.getElementById("ptoForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await fetch(`/api/boards/${encodeURIComponent(state.boardId)}/settings/pto`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        memberId: fd.get("memberId"),
        date: fd.get("date"),
        hours: Number(fd.get("hours")),
        reason: fd.get("reason"),
      }),
    });
    closeDrawer();
    await loadCapacity();
  });
}

els.drawerClose.addEventListener("click", closeDrawer);
els.drawerBackdrop.addEventListener("click", (e) => {
  if (e.target === els.drawerBackdrop) closeDrawer();
});
els.btnRebalance.addEventListener("click", openRebalanceDrawer);
els.btnSettings.addEventListener("click", openSettingsDrawer);
els.btnCsv.addEventListener("click", async () => {
  const res = await fetch(`/api/boards/${encodeURIComponent(state.boardId)}/export.csv`, {
    headers: authHeaders(),
  });
  if (!res.ok) return;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `clearcapacity-${state.boardId}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

await initMondayContext();
await loadCapacity();
