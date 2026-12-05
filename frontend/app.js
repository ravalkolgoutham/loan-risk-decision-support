/* Imperial — Loan Officer Workspace
   Beginner-friendly JavaScript using ONLY:
   variables, arrays, objects, for loops, if/else, basic DOM, fetch, async/await, and setTimeout. */

let API_BASE_URL = "http://127.0.0.1:8000";
if (window.location.protocol.indexOf("http") === 0) {
  API_BASE_URL = window.location.origin;
}

const COLORS = {
  Approved: "#166534",
  Review: "#92400e",
  Rejected: "#881337",
  Low: "#166534",
  Medium: "#92400e",
  High: "#881337",
  Navy: "#1b365d"
};

const SAMPLE_BORROWERS = [
  { id: 1, name: "Priya Sharma", phone: "555-0142", occ: "Engineer", loan: 14000, fico: 745, dti: 14.5, emp: 6, state: "CA", eligible: true, prob: 0.14, level: "Low", status: "Approved", rate: 10.6 },
  { id: 2, name: "Marcus Vance", phone: "555-0188", occ: "Shop Owner", loan: 24000, fico: 665, dti: 29.0, emp: 4, state: "TX", eligible: true, prob: 0.41, level: "Medium", status: "Review", rate: 13.8 },
  { id: 3, name: "Elena Rostova", phone: "555-0194", occ: "Nurse", loan: 10000, fico: 720, dti: 18.0, emp: 5, state: "NY", eligible: true, prob: 0.20, level: "Low", status: "Approved", rate: 11.1 },
  { id: 4, name: "Devon Brooks", phone: "555-0117", occ: "Driver", loan: 28000, fico: 605, dti: 38.5, emp: 1, state: "FL", eligible: false, prob: 0.68, level: "High", status: "Rejected", rate: 16.4 },
  { id: 5, name: "Hannah Kim", phone: "555-0163", occ: "Teacher", loan: 12000, fico: 705, dti: 21.0, emp: 7, state: "WA", eligible: true, prob: 0.25, level: "Low", status: "Approved", rate: 11.4 },
  { id: 6, name: "Carlos Mendez", phone: "555-0175", occ: "Farmer", loan: 32000, fico: 640, dti: 33.0, emp: 3, state: "IL", eligible: true, prob: 0.56, level: "Medium", status: "Review", rate: 14.9 },
  { id: 7, name: "Nadia Okafor", phone: "555-0129", occ: "Management", loan: 18000, fico: 760, dti: 12.0, emp: 8, state: "NJ", eligible: true, prob: 0.11, level: "Low", status: "Approved", rate: 10.1 },
  { id: 8, name: "Trevor Reid", phone: "555-0151", occ: "Finance_Sales", loan: 35000, fico: 595, dti: 42.0, emp: 1, state: "OH", eligible: false, prob: 0.72, level: "High", status: "Rejected", rate: 16.9 }
];

let allBorrowers = [];
let selectedId = null;
let selectedOccupation = "All";
let selectedStatus = "All";
let searchQuery = "";
let editingId = null;
let storageMode = "offline";
let offlineNotes = {};

function $(id) {
  return document.getElementById(id);
}

function formatMoney(n) {
  return "$" + Math.round(Number(n) || 0).toLocaleString();
}

function formatPct(p) {
  return Math.round((Number(p) || 0) * 100) + "%";
}

function formatLabel(text) {
  if (!text) return "";
  if (text === "Finance_Sales") return "Finance & Sales";
  if (text === "Tech_Engineering") return "Tech & Engineering";
  if (text === "Owner_SelfEmployed") return "Owner / Self-Employed";
  if (text === "Operations_Admin") return "Operations & Admin";
  return String(text);
}

function fromApiRow(row) {
  const fico = Number(row.fico) || 680;
  let rate = 12.5;
  if (row.suggested_rate !== undefined && row.suggested_rate !== null) {
    rate = Number(row.suggested_rate);
  }
  return {
    id: row.id,
    name: row.name,
    phone: row.phone || "",
    occ: row.occupation,
    loan: Number(row.loan_amnt),
    fico: fico,
    dti: Number(row.dti),
    emp: Number(row.emp_length),
    state: row.state,
    eligible: Boolean(row.eligible),
    prob: Number(row.default_prob),
    level: row.risk_level,
    status: row.status,
    rate: rate
  };
}

function showToast(msg) {
  const box = $("toast");
  box.textContent = msg;
  box.style.display = "block";
  setTimeout(function () {
    box.style.display = "none";
  }, 3000);
}

async function apiCall(method, path, body) {
  const options = {
    method: method,
    headers: { "Content-Type": "application/json" }
  };
  if (body !== undefined) {
    options.body = JSON.stringify(body);
  }
  const response = await fetch(API_BASE_URL + path, options);
  if (!response.ok) {
    throw new Error("HTTP " + response.status);
  }
  if (response.status === 204) {
    return null;
  }
  return response.json();
}

function updateConnectionBadge(mode, errText) {
  storageMode = mode;
  const badge = $("mode");
  const banner = $("mysqlBanner");

  if (mode === "mysql") {
    badge.className = "status-pill live";
    badge.textContent = "Live Data (MySQL)";
    banner.style.display = "none";
  } else if (mode === "memory") {
    badge.className = "status-pill warn";
    badge.textContent = "Session Memory (No MySQL)";
    banner.style.display = "block";
    if (errText) {
      $("mysqlErrorText").textContent = "MySQL not connected (" + errText + "). Using session records.";
    } else {
      $("mysqlErrorText").textContent = "MySQL not connected. Using session records.";
    }
  } else {
    badge.className = "status-pill err";
    badge.textContent = "Backend Offline";
    banner.style.display = "block";
    $("mysqlErrorText").textContent = "Backend is offline. Showing sample borrower records.";
  }
}

async function loadBorrowers(retryMysql) {
  try {
    let statusPath = "/api/status";
    if (retryMysql) {
      statusPath = "/api/status?retry=true";
    }
    const statusData = await apiCall("GET", statusPath);
    const list = await apiCall("GET", "/api/borrowers");
    allBorrowers = [];
    for (let i = 0; i < list.length; i++) {
      allBorrowers.push(fromApiRow(list[i]));
    }
    if (statusData.storage === "mysql") {
      updateConnectionBadge("mysql", "");
    } else {
      updateConnectionBadge("memory", statusData.mysql_error || "");
    }
  } catch (err) {
    if (allBorrowers.length === 0) {
      allBorrowers = SAMPLE_BORROWERS.slice();
    }
    updateConnectionBadge("offline", "");
  }

  renderOccupationButtons();
  renderStatusButtons();
  renderBorrowersTable();
  populateCompareSelects();
}

function getFilteredBorrowers() {
  const q = searchQuery.trim().toLowerCase();
  const out = [];
  for (let i = 0; i < allBorrowers.length; i++) {
    const b = allBorrowers[i];
    const okOcc = selectedOccupation === "All" || b.occ === selectedOccupation;
    const okStatus = selectedStatus === "All" || b.status === selectedStatus;
    const okSearch = !q || b.name.toLowerCase().indexOf(q) !== -1 || b.phone.toLowerCase().indexOf(q) !== -1;
    if (okOcc && okStatus && okSearch) {
      out.push(b);
    }
  }
  return out;
}

function renderOccupationButtons() {
  const bar = $("stack");
  bar.innerHTML = "";
  const seen = {};
  const occs = ["All"];

  for (let i = 0; i < allBorrowers.length; i++) {
    if (!seen[allBorrowers[i].occ]) {
      seen[allBorrowers[i].occ] = true;
      occs.push(allBorrowers[i].occ);
    }
  }

  for (let i = 0; i < occs.length; i++) {
    const occName = occs[i];
    let count = 0;
    for (let j = 0; j < allBorrowers.length; j++) {
      if (occName === "All" || allBorrowers[j].occ === occName) {
        count++;
      }
    }
    const btn = document.createElement("button");
    btn.type = "button";
    if (selectedOccupation === occName) {
      btn.className = "pill-btn active";
    } else {
      btn.className = "pill-btn";
    }
    if (occName === "All") {
      btn.textContent = "All Occupations (" + count + ")";
    } else {
      btn.textContent = formatLabel(occName) + " (" + count + ")";
    }
    btn.onclick = function () {
      selectedOccupation = occName;
      selectedStatus = "All";
      selectedId = null;
      $("detail").style.display = "none";
      renderOccupationButtons();
      renderStatusButtons();
      renderBorrowersTable();
    };
    bar.appendChild(btn);
  }
}

function renderStatusButtons() {
  const row = $("statusChips");
  row.innerHTML = "";
  const statuses = ["All", "Approved", "Review", "Rejected"];

  for (let i = 0; i < statuses.length; i++) {
    const st = statuses[i];
    const btn = document.createElement("button");
    btn.type = "button";
    if (selectedStatus === st) {
      btn.className = "pill-btn active";
    } else {
      btn.className = "pill-btn";
    }
    btn.textContent = st;
    btn.onclick = function () {
      selectedStatus = st;
      selectedId = null;
      $("detail").style.display = "none";
      renderStatusButtons();
      renderBorrowersTable();
    };
    row.appendChild(btn);
  }
}

function renderBorrowersTable() {
  const rows = getFilteredBorrowers();
  if (selectedOccupation === "All") {
    $("dTitle").textContent = "All Borrowers";
  } else {
    $("dTitle").textContent = formatLabel(selectedOccupation);
  }
  $("dSub").textContent = rows.length + " borrower(s) found. Click any row to inspect.";

  const tbl = $("tbl");
  tbl.innerHTML = "";

  if (rows.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.textContent = "No borrowers match the current filter.";
    tr.appendChild(td);
    tbl.appendChild(tr);
    return;
  }

  const headers = ["Name", "Phone", "Occupation", "Loan", "FICO", "Est. Risk", "APR", "Status"];
  const headRow = document.createElement("tr");
  for (let h = 0; h < headers.length; h++) {
    const th = document.createElement("th");
    th.textContent = headers[h];
    headRow.appendChild(th);
  }
  tbl.appendChild(headRow);

  for (let i = 0; i < rows.length; i++) {
    const b = rows[i];
    const tr = document.createElement("tr");
    if (b.id === selectedId) {
      tr.className = "clickable selected";
    } else {
      tr.className = "clickable";
    }

    const vals = [
      b.name,
      b.phone || "-",
      formatLabel(b.occ),
      formatMoney(b.loan),
      String(b.fico),
      formatPct(b.prob),
      b.rate.toFixed(2) + "%",
      b.status
    ];

    for (let c = 0; c < vals.length; c++) {
      const td = document.createElement("td");
      if (c === 7) {
        const badge = document.createElement("span");
        badge.className = "badge " + b.status;
        badge.textContent = b.status.toUpperCase();
        td.appendChild(badge);
      } else {
        td.textContent = vals[c];
      }
      tr.appendChild(td);
    }

    tr.onclick = function () {
      selectedId = b.id;
      renderBorrowersTable();
      renderBorrowerDetail(b);
    };
    tbl.appendChild(tr);
  }
}

function calcMonthlyEmi(loan, apr) {
  const months = 36;
  const r = Number(apr || 12.5) / 100 / 12;
  if (r <= 0) {
    return Math.round(Number(loan) / months);
  }
  const factor = Math.pow(1 + r, months);
  return Math.round((Number(loan) * r * factor) / (factor - 1));
}

function renderBorrowerDetail(b) {
  const box = $("detail");
  box.style.display = "block";
  box.innerHTML = "";

  const head = document.createElement("div");
  head.className = "box-head";
  const title = document.createElement("h3");
  title.textContent = "Case File: " + b.name + " (#" + b.id + ")";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "btn small";
  closeBtn.textContent = "Close";
  closeBtn.onclick = function () {
    selectedId = null;
    box.style.display = "none";
    renderBorrowersTable();
  };
  head.appendChild(title);
  head.appendChild(closeBtn);
  box.appendChild(head);

  let stage1Text = "Rejected";
  if (b.eligible) {
    stage1Text = "Eligible";
  }
  const info = document.createElement("p");
  info.className = "muted";
  info.textContent = "Occupation: " + formatLabel(b.occ) + " | State: " + b.state + " | Phone: " + (b.phone || "N/A")
    + " | Loan: " + formatMoney(b.loan) + " | FICO: " + b.fico + " | DTI: " + b.dti + "% | Stage 1: "
    + stage1Text + " | Suggested APR: " + b.rate.toFixed(2) + "% | Est. EMI (36m): "
    + formatMoney(calcMonthlyEmi(b.loan, b.rate)) + "/mo";
  box.appendChild(info);

  const riskLabel = document.createElement("p");
  riskLabel.textContent = "Stage 2 Estimated Repayment Risk: " + formatPct(b.prob) + " (" + b.level + ")";
  box.appendChild(riskLabel);

  const track = document.createElement("div");
  track.className = "meter-track";
  const fill = document.createElement("div");
  fill.className = "meter-fill";
  fill.style.width = Math.min(100, Math.round(b.prob * 100)) + "%";
  fill.style.backgroundColor = COLORS[b.level] || COLORS.Navy;
  track.appendChild(fill);
  box.appendChild(track);

  const actions = document.createElement("div");
  actions.className = "pill-row";
  actions.style.marginTop = "12px";

  if (b.status !== "Approved") {
    const approveBtn = document.createElement("button");
    approveBtn.type = "button";
    approveBtn.className = "btn primary small";
    approveBtn.textContent = "Approve File";
    approveBtn.onclick = function () { setBorrowerDecision(b, "Approved"); };
    actions.appendChild(approveBtn);
  }

  if (b.status !== "Rejected") {
    const rejectBtn = document.createElement("button");
    rejectBtn.type = "button";
    rejectBtn.className = "btn small danger";
    rejectBtn.textContent = "Reject File";
    rejectBtn.onclick = function () { setBorrowerDecision(b, "Rejected"); };
    actions.appendChild(rejectBtn);
  }

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "btn small";
  editBtn.textContent = "Edit Borrower";
  editBtn.onclick = function () { openEditModal(b); };

  const delBtn = document.createElement("button");
  delBtn.type = "button";
  delBtn.className = "btn small danger";
  delBtn.textContent = "Delete Borrower";
  delBtn.onclick = function () { deleteBorrower(b); };

  const printBtn = document.createElement("button");
  printBtn.type = "button";
  printBtn.className = "btn small";
  printBtn.textContent = "Print File";
  printBtn.onclick = function () { window.print(); };

  actions.appendChild(editBtn);
  actions.appendChild(printBtn);
  actions.appendChild(delBtn);
  box.appendChild(actions);

  const noteTitle = document.createElement("h3");
  noteTitle.textContent = "Officer Review Notes";
  noteTitle.style.marginTop = "12px";
  box.appendChild(noteTitle);

  const noteForm = document.createElement("div");
  noteForm.className = "pill-row";
  const noteInput = document.createElement("input");
  noteInput.type = "text";
  noteInput.placeholder = "Enter a review note...";
  noteInput.style.flex = "1";
  const saveNoteBtn = document.createElement("button");
  saveNoteBtn.type = "button";
  saveNoteBtn.className = "btn primary small";
  saveNoteBtn.textContent = "Save Note";
  noteForm.appendChild(noteInput);
  noteForm.appendChild(saveNoteBtn);
  box.appendChild(noteForm);

  const noteList = document.createElement("div");
  box.appendChild(noteList);

  saveNoteBtn.onclick = function () {
    saveNote(b.id, noteInput, noteList);
  };

  loadNotes(b.id, noteList);
}

async function loadNotes(bid, listEl) {
  listEl.innerHTML = "";
  let notes = [];
  if (storageMode === "offline") {
    notes = offlineNotes[bid] || [];
  } else {
    try {
      const res = await apiCall("GET", "/api/borrowers/" + bid + "/notes");
      notes = res.notes || [];
    } catch (err) {
      notes = offlineNotes[bid] || [];
    }
  }

  if (notes.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No notes recorded for this borrower yet.";
    listEl.appendChild(empty);
    return;
  }

  for (let i = 0; i < notes.length; i++) {
    const item = document.createElement("div");
    item.className = "note-item";
    const text = document.createElement("p");
    text.textContent = notes[i].note_text;
    const ts = document.createElement("small");
    ts.textContent = notes[i].created_at || "Just now";
    item.appendChild(text);
    item.appendChild(ts);
    listEl.appendChild(item);
  }
}

async function saveNote(bid, inputEl, listEl) {
  const text = inputEl.value.trim();
  if (!text) {
    showToast("Please enter a note.");
    return;
  }
  if (storageMode === "offline") {
    if (!offlineNotes[bid]) {
      offlineNotes[bid] = [];
    }
    offlineNotes[bid].unshift({ note_text: text, created_at: "Offline session" });
    inputEl.value = "";
    loadNotes(bid, listEl);
    showToast("Note saved locally.");
    return;
  }
  try {
    await apiCall("POST", "/api/borrowers/" + bid + "/notes", { note_text: text });
    inputEl.value = "";
    await loadNotes(bid, listEl);
    showToast("Note saved.");
  } catch (err) {
    showToast("Could not save note.");
  }
}

async function setBorrowerDecision(b, newStatus) {
  const noteText = "Officer decision updated to " + newStatus + " after review.";
  if (storageMode === "offline") {
    b.status = newStatus;
    if (newStatus === "Approved") {
      b.eligible = true;
    }
    if (!offlineNotes[b.id]) {
      offlineNotes[b.id] = [];
    }
    offlineNotes[b.id].unshift({ note_text: noteText, created_at: "Offline session" });
    renderOccupationButtons();
    renderBorrowersTable();
    renderBorrowerDetail(b);
    showToast(b.name + " marked " + newStatus + ".");
    return;
  }

  try {
    let eligibleFlag = b.eligible;
    if (newStatus === "Approved") {
      eligibleFlag = true;
    }
    const updated = await apiCall("PUT", "/api/borrowers/" + b.id, {
      name: b.name,
      phone: b.phone || "",
      occupation: b.occ,
      loan_amnt: Math.round(b.loan),
      fico: Math.round(b.fico),
      dti: b.dti,
      emp_length: b.emp,
      state: b.state,
      eligible: eligibleFlag,
      default_prob: b.prob,
      risk_level: b.level,
      status: newStatus
    });
    await apiCall("POST", "/api/borrowers/" + b.id + "/notes", { note_text: noteText });
    selectedId = b.id;
    await loadBorrowers(false);
    renderBorrowerDetail(fromApiRow(updated));
    showToast(b.name + " marked " + newStatus + ".");
  } catch (err) {
    showToast("Could not update decision.");
  }
}

async function deleteBorrower(b) {
  if (!confirm("Delete " + b.name + "?")) {
    return;
  }
  if (storageMode === "offline") {
    const kept = [];
    for (let i = 0; i < allBorrowers.length; i++) {
      if (allBorrowers[i].id !== b.id) {
        kept.push(allBorrowers[i]);
      }
    }
    allBorrowers = kept;
    selectedId = null;
    $("detail").style.display = "none";
    renderOccupationButtons();
    renderBorrowersTable();
    showToast("Removed from offline view.");
    return;
  }
  try {
    await apiCall("DELETE", "/api/borrowers/" + b.id);
    selectedId = null;
    $("detail").style.display = "none";
    await loadBorrowers(false);
    showToast(b.name + " deleted.");
  } catch (err) {
    showToast("Delete failed.");
  }
}

function toDropdownOccupation(selectEl, rawOcc) {
  const aliases = {
    Education: "Teacher",
    Tech_Engineering: "Engineer",
    Healthcare: "Nurse",
    Owner_SelfEmployed: "Shop Owner",
    Operations_Admin: "Driver"
  };
  const val = aliases[rawOcc] || rawOcc || "Other";
  for (let i = 0; i < selectEl.options.length; i++) {
    if (selectEl.options[i].value === val) {
      return val;
    }
  }
  return "Other";
}

function readRevolvingBalance() {
  const raw = $("fRevol").value.trim();
  if (raw === "") {
    return 12000;
  }
  const num = Number(raw);
  if (isNaN(num) || num < 0) {
    return 12000;
  }
  return num;
}

function openNewModal() {
  editingId = null;
  $("slipTitle").textContent = "New Borrower";
  $("go").textContent = "Check Eligibility & Save";
  $("fName").value = "";
  $("fPhone").value = "";
  $("fOcc").value = "Teacher";
  $("fState").value = "CA";
  $("fLoan").value = "12000";
  $("oLoan").textContent = formatMoney(12000);
  $("fFico").value = "690";
  $("oFico").textContent = "690";
  $("fDti").value = "20";
  $("oDti").textContent = "20%";
  $("fInc").value = "65000";
  $("fRevol").value = "12000";
  $("fGrade").value = "B";
  $("fHome").value = "RENT";
  $("fPurpose").value = "debt_consolidation";
  $("fEmp").value = "4";
  $("nameHint").textContent = "";
  $("veil").style.display = "block";
  $("slip").style.display = "block";
}

function openEditModal(b) {
  editingId = b.id;
  $("slipTitle").textContent = "Edit Borrower";
  $("go").textContent = "Save Changes";
  $("fName").value = b.name;
  $("fPhone").value = b.phone || "";
  $("fOcc").value = toDropdownOccupation($("fOcc"), b.occ);
  if (b.state === "OTHER") {
    $("fState").value = "WA";
  } else {
    $("fState").value = b.state;
  }
  $("fLoan").value = String(b.loan);
  $("oLoan").textContent = formatMoney(b.loan);
  $("fFico").value = String(b.fico);
  $("oFico").textContent = String(b.fico);
  $("fDti").value = String(b.dti);
  $("oDti").textContent = b.dti + "%";
  $("fInc").value = "65000";
  $("fRevol").value = "12000";
  $("fGrade").value = "B";
  $("fHome").value = "RENT";
  $("fPurpose").value = "debt_consolidation";
  $("fEmp").value = String(b.emp);
  $("nameHint").textContent = "";
  $("veil").style.display = "block";
  $("slip").style.display = "block";
}

function closeModal() {
  $("veil").style.display = "none";
  $("slip").style.display = "none";
}

async function handleNewBorrowerSubmit() {
  const nameVal = $("fName").value.trim();
  if (!nameVal) {
    $("nameHint").textContent = "Please enter the borrower's full name.";
    $("fName").focus();
    return;
  }
  $("nameHint").textContent = "";

  const payload = {
    name: nameVal,
    phone: $("fPhone").value.trim(),
    occupation: $("fOcc").value,
    loan_amnt: Math.round(Number($("fLoan").value)),
    fico: Math.round(Number($("fFico").value)),
    dti: Number($("fDti").value),
    emp_length: Math.max(0, Math.round(Number($("fEmp").value) || 0)),
    state: $("fState").value,
    annual_inc: Number($("fInc").value) || 65000,
    revol_bal: readRevolvingBalance(),
    grade: $("fGrade").value,
    home_ownership: $("fHome").value,
    purpose: $("fPurpose").value
  };

  const wasEdit = editingId !== null;
  const btn = $("go");
  btn.disabled = true;
  btn.textContent = "Saving...";

  try {
    let saved;
    if (wasEdit) {
      const scored = await apiCall("POST", "/predict", {
        loan_amnt: payload.loan_amnt,
        fico: payload.fico,
        dti: payload.dti,
        emp_length: payload.emp_length,
        addr_state: payload.state,
        occupation_category: payload.occupation,
        annual_inc: payload.annual_inc,
        revol_bal: payload.revol_bal,
        grade: payload.grade,
        home_ownership: payload.home_ownership,
        purpose: payload.purpose
      });
      payload.eligible = scored.eligible;
      payload.default_prob = scored.default_probability;
      payload.risk_level = scored.risk_level;
      payload.status = scored.status;
      saved = await apiCall("PUT", "/api/borrowers/" + editingId, payload);
    } else {
      saved = await apiCall("POST", "/api/borrowers", payload);
    }

    setTimeout(async function () {
      closeModal();
      selectedId = saved.id;
      selectedOccupation = "All";
      selectedStatus = "All";
      await loadBorrowers(false);
      showView("desk");
      renderBorrowerDetail(fromApiRow(saved));
      showToast(saved.name + " saved (" + saved.status.toUpperCase() + ").");
    }, 300);
  } catch (err) {
    showToast("Could not save borrower. Verify FastAPI is running.");
  } finally {
    btn.disabled = false;
    if (wasEdit) {
      btn.textContent = "Save Changes";
    } else {
      btn.textContent = "Check Eligibility & Save";
    }
  }
}

async function runWhatIf() {
  const out = $("wiResult");
  out.textContent = "Scoring...";
  try {
    const loanVal = Number($("wiLoan").value);
    const res = await apiCall("POST", "/predict", {
      loan_amnt: loanVal,
      fico: Number($("wiFico").value),
      dti: Number($("wiDti").value),
      emp_length: Number($("wiEmp").value),
      addr_state: $("wiState").value,
      occupation_category: $("wiOcc").value
    });
    const rate = res.suggested_int_rate || 12.5;
    out.textContent = "Stage 1: " + res.decision + " (" + formatPct(res.approval_probability)
      + ") | Stage 2 Risk: " + formatPct(res.default_probability) + " (" + res.risk_level
      + ") | Suggested APR: " + rate + "% | Est. EMI (36m): "
      + formatMoney(calcMonthlyEmi(loanVal, rate)) + "/mo";
  } catch (err) {
    out.textContent = "What-If prediction requires the live FastAPI backend.";
  }
}

function populateCompareSelects() {
  const selA = $("cmpA");
  const selB = $("cmpB");
  selA.innerHTML = "";
  selB.innerHTML = "";
  for (let i = 0; i < allBorrowers.length; i++) {
    const b = allBorrowers[i];
    const optA = document.createElement("option");
    optA.value = String(b.id);
    optA.textContent = b.name + " (" + formatLabel(b.occ) + ")";
    selA.appendChild(optA);

    const optB = document.createElement("option");
    optB.value = String(b.id);
    optB.textContent = b.name + " (" + formatLabel(b.occ) + ")";
    selB.appendChild(optB);
  }
  if (allBorrowers.length > 1) {
    selB.selectedIndex = 1;
  }
  renderCompareTable();
}

function renderCompareTable() {
  const idA = Number($("cmpA").value);
  const idB = Number($("cmpB").value);
  let a = null;
  let b = null;
  for (let i = 0; i < allBorrowers.length; i++) {
    if (allBorrowers[i].id === idA) a = allBorrowers[i];
    if (allBorrowers[i].id === idB) b = allBorrowers[i];
  }
  const tbl = $("cmpTable");
  tbl.innerHTML = "";
  if (!a || !b) {
    return;
  }

  const rows = [
    ["Metric", a.name, b.name],
    ["Occupation", formatLabel(a.occ), formatLabel(b.occ)],
    ["Loan Amount", formatMoney(a.loan), formatMoney(b.loan)],
    ["FICO Score", String(a.fico), String(b.fico)],
    ["DTI", a.dti + "%", b.dti + "%"],
    ["Est. Risk", formatPct(a.prob), formatPct(b.prob)],
    ["Decision", a.status, b.status]
  ];
  for (let i = 0; i < rows.length; i++) {
    const tr = document.createElement("tr");
    for (let c = 0; c < 3; c++) {
      let tag = "td";
      if (i === 0) {
        tag = "th";
      }
      const cell = document.createElement(tag);
      cell.textContent = rows[i][c];
      tr.appendChild(cell);
    }
    tbl.appendChild(tr);
  }
}

function renderSimpleBars(targetId, items, defaultColor) {
  const container = $(targetId);
  container.innerHTML = "";
  let maxVal = 1;
  for (let i = 0; i < items.length; i++) {
    if (items[i][1] > maxVal) {
      maxVal = items[i][1];
    }
  }
  for (let i = 0; i < items.length; i++) {
    const row = document.createElement("div");
    row.className = "bar-row";
    const lab = document.createElement("span");
    lab.className = "bar-label";
    lab.textContent = formatLabel(items[i][0]);
    const track = document.createElement("div");
    track.className = "bar-track";
    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.width = Math.round((items[i][1] / maxVal) * 100) + "%";
    fill.style.backgroundColor = items[i][2] || defaultColor;
    track.appendChild(fill);
    const val = document.createElement("span");
    val.className = "bar-val";
    val.textContent = String(items[i][1]);
    row.appendChild(lab);
    row.appendChild(track);
    row.appendChild(val);
    container.appendChild(row);
  }
}

async function renderSummary() {
  let s = null;
  try {
    s = await apiCall("GET", "/api/dashboard-summary");
  } catch (err) {
    let app = 0;
    let rev = 0;
    let rej = 0;
    let probSum = 0;
    let vol = 0;
    let appVol = 0;
    const byOcc = {};
    for (let i = 0; i < allBorrowers.length; i++) {
      const b = allBorrowers[i];
      if (b.status === "Approved") {
        app++;
        appVol += b.loan;
      } else if (b.status === "Review") {
        rev++;
      } else {
        rej++;
      }
      probSum += b.prob;
      vol += b.loan;
      byOcc[b.occ] = (byOcc[b.occ] || 0) + 1;
    }
    let avgProb = 0;
    if (allBorrowers.length > 0) {
      avgProb = probSum / allBorrowers.length;
    }
    s = {
      total: allBorrowers.length,
      approved: app,
      review: rev,
      rejected: rej,
      total_loan_volume: vol,
      approved_loan_volume: appVol,
      avg_default_prob: avgProb,
      by_occupation: byOcc
    };
  }

  const cards = $("cards");
  cards.innerHTML = "";
  const kpis = [
    ["Total Borrowers", String(s.total)],
    ["Approved Files", String(s.approved)],
    ["Rejected Files", String(s.rejected)],
    ["Total Volume", formatMoney(s.total_loan_volume)],
    ["Approved Volume", formatMoney(s.approved_loan_volume)],
    ["Avg Default Risk", formatPct(s.avg_default_prob)]
  ];
  for (let i = 0; i < kpis.length; i++) {
    const card = document.createElement("div");
    card.className = "kpi-card";
    const sm = document.createElement("small");
    sm.textContent = kpis[i][0];
    const st = document.createElement("strong");
    st.textContent = kpis[i][1];
    card.appendChild(sm);
    card.appendChild(st);
    cards.appendChild(card);
  }

  renderSimpleBars("chDecision", [
    ["Approved", s.approved, COLORS.Approved],
    ["Review", s.review, COLORS.Review],
    ["Rejected", s.rejected, COLORS.Rejected]
  ], COLORS.Navy);

  let low = 0;
  let med = 0;
  let high = 0;
  for (let i = 0; i < allBorrowers.length; i++) {
    if (allBorrowers[i].level === "Low") {
      low++;
    } else if (allBorrowers[i].level === "High") {
      high++;
    } else {
      med++;
    }
  }
  renderSimpleBars("chRisk", [
    ["Low", low, COLORS.Low],
    ["Medium", med, COLORS.Medium],
    ["High", high, COLORS.High]
  ], COLORS.Navy);

  const occItems = [];
  const keys = Object.keys(s.by_occupation || {});
  for (let i = 0; i < keys.length; i++) {
    occItems.push([keys[i], s.by_occupation[keys[i]], COLORS.Navy]);
  }
  renderSimpleBars("chOcc", occItems, COLORS.Navy);
}

async function renderChecks() {
  const ratio = Number($("costRatio").value) || 5;
  $("costRatioOut").textContent = ratio + " : 1";
  try {
    const opt = await apiCall("GET", "/api/optimize-threshold?cost_false_approval=" + ratio + "&cost_false_rejection=1");
    $("thr").textContent = "Optimal Stage 1 Cutoff: " + formatPct(opt.optimal_threshold)
      + " (Minimum Loss: " + Math.round(opt.minimum_portfolio_cost).toLocaleString() + ")";
  } catch (err) {
    $("thr").textContent = "Threshold check unavailable while backend is offline.";
  }

  const groupCol = $("fairGroupSelect").value || "home_ownership";
  const fairTbl = $("fair");
  fairTbl.innerHTML = "";
  try {
    const fair = await apiCall("GET", "/fairness-audit/" + groupCol);
    const list = fair.fairness_audit_by_housing || [];
    const head = document.createElement("tr");
    const cols = ["Group", "Borrowers", "False Positive Rate"];
    for (let c = 0; c < cols.length; c++) {
      const th = document.createElement("th");
      th.textContent = cols[c];
      head.appendChild(th);
    }
    fairTbl.appendChild(head);
    for (let i = 0; i < list.length; i++) {
      const tr = document.createElement("tr");
      const countVal = list[i].total_borrowers != null ? list[i].total_borrowers : 0;
      const vals = [
        formatLabel(list[i].group || list[i].home_ownership),
        String(countVal),
        formatPct(list[i].false_positive_rate)
      ];
      for (let c = 0; c < vals.length; c++) {
        const td = document.createElement("td");
        td.textContent = vals[c];
        tr.appendChild(td);
      }
      fairTbl.appendChild(tr);
    }
  } catch (err) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.textContent = "Fairness audit unavailable while offline.";
    tr.appendChild(td);
    fairTbl.appendChild(tr);
  }

  const drvEl = $("driversList");
  drvEl.innerHTML = "";
  try {
    const res = await apiCall("GET", "/api/model-drivers");
    const drivers = res.drivers || [];
    if (drivers.length > 0) {
      for (let i = 0; i < drivers.length; i++) {
        const p = document.createElement("p");
        p.textContent = formatLabel(drivers[i].feature) + ": " + drivers[i].coefficient;
        drvEl.appendChild(p);
      }
    } else {
      const s1 = res.stage1_global_importances || [];
      for (let i = 0; i < s1.length; i++) {
        const p = document.createElement("p");
        p.textContent = formatLabel(s1[i].feature) + ": " + (s1[i].importance * 100).toFixed(1) + "%";
        drvEl.appendChild(p);
      }
    }
  } catch (err) {
    drvEl.textContent = "Model drivers unavailable while offline.";
  }
}

function showView(viewName) {
  const views = document.querySelectorAll(".view");
  for (let i = 0; i < views.length; i++) {
    if (views[i].id === "v-" + viewName) {
      views[i].className = "view active";
    } else {
      views[i].className = "view";
    }
  }
  const btns = document.querySelectorAll(".nav-btn");
  for (let i = 0; i < btns.length; i++) {
    if (btns[i].getAttribute("data-view") === viewName) {
      btns[i].className = "nav-btn active";
    } else {
      btns[i].className = "nav-btn";
    }
  }
  if (viewName === "summary") {
    renderSummary();
  }
  if (viewName === "checks") {
    renderChecks();
  }
  if (viewName === "tools") {
    populateCompareSelects();
  }
}

function initWorkspace() {
  const navBtns = document.querySelectorAll(".nav-btn");
  for (let i = 0; i < navBtns.length; i++) {
    navBtns[i].onclick = function () {
      showView(this.getAttribute("data-view"));
    };
  }

  $("openSlip").onclick = openNewModal;
  $("closeSlip").onclick = closeModal;
  $("veil").onclick = closeModal;
  $("go").onclick = handleNewBorrowerSubmit;

  $("searchBox").oninput = function (e) {
    searchQuery = e.target.value;
    renderBorrowersTable();
  };

  $("fLoan").oninput = function (e) { $("oLoan").textContent = formatMoney(e.target.value); };
  $("fFico").oninput = function (e) { $("oFico").textContent = e.target.value; };
  $("fDti").oninput = function (e) { $("oDti").textContent = e.target.value + "%"; };

  $("wiLoan").oninput = function (e) { $("wiLoanOut").textContent = formatMoney(e.target.value); };
  $("wiFico").oninput = function (e) { $("wiFicoOut").textContent = e.target.value; };
  $("wiDti").oninput = function (e) { $("wiDtiOut").textContent = e.target.value + "%"; };
  $("wiEmp").oninput = function (e) { $("wiEmpOut").textContent = e.target.value + " yrs"; };
  $("wiRun").onclick = runWhatIf;

  $("cmpA").onchange = renderCompareTable;
  $("cmpB").onchange = renderCompareTable;
  $("costRatio").oninput = renderChecks;
  $("fairGroupSelect").onchange = renderChecks;

  $("retryMysqlBtn").onclick = function () { loadBorrowers(true); };
  $("dismissMysqlBtn").onclick = function () { $("mysqlBanner").style.display = "none"; };

  loadBorrowers(false);
}

initWorkspace();
