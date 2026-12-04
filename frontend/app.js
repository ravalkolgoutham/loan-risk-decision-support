/* Base API URL: uses the current Render or local host automatically */
let API_BASE_URL = "http://127.0.0.1:8000";
if (window.location.protocol.indexOf("http") === 0) {
  API_BASE_URL = window.location.origin;
}

/* Color map matching the CSS variables */
const COLORS = {
  Approved: "#2E9E5B",
  Review: "#E8A317",
  Rejected: "#D64545",
  Low: "#2E9E5B",
  Medium: "#E8A317",
  High: "#D64545",
  Navy: "#1F3A5F"
};

/* Sample fallback data used only when backend is unreachable */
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

/* Workspace state variables */
let allBorrowers = [];
let selectedId = null;
let selectedOccupation = "All";
let selectedStatus = "All";
let searchQuery = "";
let editingId = null;
let storageMode = "offline";
let offlineNotes = {};

/* Short helper to get an element by ID */
function $(id) {
  return document.getElementById(id);
}

/* Format dollar amounts cleanly */
function formatMoney(n) {
  return "$" + Math.round(Number(n) || 0).toLocaleString();
}

/* Format 0..1 probabilities as whole percentages */
function formatPct(p) {
  return Math.round((Number(p) || 0) * 100) + "%";
}

/* Convert backend status values into ACCEPT, REVIEW, or REJECT */
function decisionWord(status) {
  if (status === "Approved") return "ACCEPT";
  if (status === "Review") return "REVIEW";
  return "REJECT";
}

/* Build one plain-English sentence explaining the final decision */
function decisionSentence(b) {
  if (b.status === "Approved") {
    return "This borrower meets lending rules with a low estimated default risk of " + formatPct(b.prob) + ".";
  }
  if (b.status === "Review") {
    return "This borrower passed initial checks, but a " + formatPct(b.prob) + " risk requires officer review.";
  }
  return "This borrower did not pass eligibility checks due to high credit or repayment risk.";
}

/* Make backend occupation names easy to read */
function formatLabel(text) {
  if (!text) return "";
  if (text === "Finance_Sales") return "Finance & Sales";
  if (text === "Tech_Engineering") return "Tech & Engineering";
  if (text === "Owner_SelfEmployed") return "Owner / Self-Employed";
  if (text === "Operations_Admin") return "Operations & Admin";
  return String(text);
}

/* Convert a backend API row into a clean UI borrower object */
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

/* Display a temporary status message at the bottom right */
function showToast(msg) {
  const box = $("toast");
  box.textContent = msg;
  box.style.display = "block";
  setTimeout(function () {
    box.style.display = "none";
  }, 3000);
}

/* Helper to call FastAPI JSON endpoints */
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

/* Update the header connection status pill and MySQL notice banner */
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
    badge.textContent = "Session Memory";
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

/* Load borrower records from FastAPI and update the Desk view */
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

  /* Show the selected or first borrower in the Result card immediately */
  if (allBorrowers.length > 0) {
    let current = allBorrowers[0];
    for (let i = 0; i < allBorrowers.length; i++) {
      if (allBorrowers[i].id === selectedId) {
        current = allBorrowers[i];
        break;
      }
    }
    selectedId = current.id;
    renderBorrowerDetail(current);
  }
}

/* Filter borrowers by selected occupation, decision, and search text */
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

/* Render occupation filter buttons */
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
    btn.className = selectedOccupation === occName ? "pill-btn active" : "pill-btn";
    btn.textContent = (occName === "All" ? "All Occupations" : formatLabel(occName)) + " (" + count + ")";
    btn.onclick = function () {
      selectedOccupation = occName;
      selectedStatus = "All";
      renderOccupationButtons();
      renderStatusButtons();
      renderBorrowersTable();
    };
    bar.appendChild(btn);
  }
}

/* Render decision status filter buttons */
function renderStatusButtons() {
  const row = $("statusChips");
  row.innerHTML = "";
  const statuses = [
    ["All", "All"],
    ["Approved", "ACCEPT"],
    ["Review", "REVIEW"],
    ["Rejected", "REJECT"]
  ];

  for (let i = 0; i < statuses.length; i++) {
    const statusVal = statuses[i][0];
    const statusLabel = statuses[i][1];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = selectedStatus === statusVal ? "pill-btn active" : "pill-btn";
    btn.textContent = statusLabel;
    btn.onclick = function () {
      selectedStatus = statusVal;
      renderStatusButtons();
      renderBorrowersTable();
    };
    row.appendChild(btn);
  }
}

/* Render the saved borrowers table */
function renderBorrowersTable() {
  const rows = getFilteredBorrowers();
  $("dTitle").textContent = selectedOccupation === "All" ? "Saved Borrowers" : formatLabel(selectedOccupation);
  $("dSub").textContent = rows.length + " borrower(s) found. Click any row to view the decision above.";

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

  const headers = ["Name", "Phone", "Occupation", "Loan", "FICO", "Est. Risk", "APR", "Decision"];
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
    tr.className = b.id === selectedId ? "clickable selected" : "clickable";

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
        badge.textContent = decisionWord(b.status);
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

/* Render the Result card with the centered ACCEPT / REVIEW / REJECT badge */
function renderBorrowerDetail(b) {
  const box = $("detail");
  box.innerHTML = "";

  const head = document.createElement("div");
  head.className = "card-head";
  const title = document.createElement("h2");
  title.textContent = "Result: " + b.name;
  head.appendChild(title);
  box.appendChild(head);

  /* Centered 140x48px decision badge + one plain-English explanation line */
  const wrap = document.createElement("div");
  wrap.className = "decision-wrap";

  const badge = document.createElement("div");
  badge.className = "decision-badge " + b.status;
  badge.textContent = decisionWord(b.status);
  wrap.appendChild(badge);

  const reason = document.createElement("p");
  reason.className = "decision-reason";
  reason.textContent = decisionSentence(b);
  wrap.appendChild(reason);
  box.appendChild(wrap);

  /* Short borrower summary and risk bar */
  const stage1Text = b.eligible ? "Eligible" : "Not Eligible";
  const info = document.createElement("p");
  info.className = "muted";
  info.textContent = "Occupation: " + formatLabel(b.occ) + " | State: " + b.state
    + " | Loan: " + formatMoney(b.loan) + " | FICO: " + b.fico + " | DTI: " + b.dti + "%"
    + " | Stage 1: " + stage1Text + " | Suggested APR: " + b.rate.toFixed(2) + "%";
  box.appendChild(info);

  const riskLabel = document.createElement("p");
  riskLabel.textContent = "Estimated Repayment Risk: " + formatPct(b.prob) + " (" + b.level + ")";
  box.appendChild(riskLabel);

  const track = document.createElement("div");
  track.className = "meter-track";
  const fill = document.createElement("div");
  fill.className = "meter-fill";
  fill.style.width = Math.min(100, Math.round(b.prob * 100)) + "%";
  fill.style.backgroundColor = COLORS[b.level] || COLORS.Navy;
  track.appendChild(fill);
  box.appendChild(track);

  /* Edit and Delete borrower actions */
  const actions = document.createElement("div");
  actions.className = "pill-row";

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

  actions.appendChild(editBtn);
  actions.appendChild(delBtn);
  box.appendChild(actions);

  /* Officer review notes section */
  const noteTitle = document.createElement("h3");
  noteTitle.textContent = "Officer Review Notes";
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

/* Load review notes for a borrower */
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

/* Save a review note for a borrower */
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

/* Delete a borrower record */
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
    selectedId = allBorrowers.length > 0 ? allBorrowers[0].id : null;
    renderOccupationButtons();
    renderBorrowersTable();
    if (allBorrowers.length > 0) {
      renderBorrowerDetail(allBorrowers[0]);
    } else {
      $("detail").innerHTML = "<p class='muted'>No borrowers left. Use the form to add one.</p>";
    }
    showToast("Removed from offline view.");
    return;
  }
  try {
    await apiCall("DELETE", "/api/borrowers/" + b.id);
    selectedId = null;
    await loadBorrowers(false);
    showToast(b.name + " deleted.");
  } catch (err) {
    showToast("Delete failed.");
  }
}

/* Map canonical backend occupations onto form dropdown choices */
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

/* Read numeric revolving balance safely without overwriting 0 */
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

/* Reset the Borrower Form card back to blank defaults */
function openNewModal() {
  editingId = null;
  $("slipTitle").textContent = "Borrower Details";
  $("go").textContent = "Check Decision & Save Borrower";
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
}

/* Load an existing borrower into the Borrower Form card for editing */
function openEditModal(b) {
  editingId = b.id;
  $("slipTitle").textContent = "Edit Borrower: " + b.name;
  $("go").textContent = "Update Decision & Save";
  $("fName").value = b.name;
  $("fPhone").value = b.phone || "";
  $("fOcc").value = toDropdownOccupation($("fOcc"), b.occ);
  $("fState").value = b.state === "OTHER" ? "WA" : b.state;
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
  $("fName").focus();
}

/* Submit new or edited borrower, score via FastAPI, save, and display Result card */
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
  btn.textContent = "Checking...";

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
      editingId = null;
      selectedId = saved.id;
      selectedOccupation = "All";
      selectedStatus = "All";
      await loadBorrowers(false);
      showView("desk");
      renderBorrowerDetail(fromApiRow(saved));
      showToast(saved.name + ": " + decisionWord(saved.status));
    }, 250);
  } catch (err) {
    showToast("Could not save borrower. Verify FastAPI is running.");
  } finally {
    btn.disabled = false;
    $("slipTitle").textContent = "Borrower Details";
    btn.textContent = "Check Decision & Save Borrower";
  }
}

/* Run non-persistent What-If scenario via POST /predict */
async function runWhatIf() {
  const out = $("wiResult");
  out.textContent = "Checking...";
  try {
    const res = await apiCall("POST", "/predict", {
      loan_amnt: Number($("wiLoan").value),
      fico: Number($("wiFico").value),
      dti: Number($("wiDti").value),
      emp_length: Number($("wiEmp").value),
      addr_state: $("wiState").value,
      occupation_category: $("wiOcc").value
    });
    const rate = res.suggested_int_rate || 12.5;
    out.textContent = "Decision: " + decisionWord(res.status)
      + " | Approval Chance: " + formatPct(res.approval_probability)
      + " | Default Risk: " + formatPct(res.default_probability)
      + " | Suggested APR: " + rate + "%";
  } catch (err) {
    out.textContent = "What-If prediction requires the live FastAPI backend.";
  }
}

/* Fill Borrower A and B dropdowns */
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

/* Render side-by-side comparison table */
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
    ["Decision", decisionWord(a.status), decisionWord(b.status)]
  ];
  for (let i = 0; i < rows.length; i++) {
    const tr = document.createElement("tr");
    for (let c = 0; c < 3; c++) {
      const cell = document.createElement(i === 0 ? "th" : "td");
      cell.textContent = rows[i][c];
      tr.appendChild(cell);
    }
    tbl.appendChild(tr);
  }
}

/* Draw horizontal percentage bars */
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

/* Load Portfolio Summary KPIs and charts */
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
    const avgProb = allBorrowers.length > 0 ? probSum / allBorrowers.length : 0;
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
    ["Accepted Files", String(s.approved)],
    ["Rejected Files", String(s.rejected)],
    ["Total Volume", formatMoney(s.total_loan_volume)],
    ["Accepted Volume", formatMoney(s.approved_loan_volume)],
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
    ["ACCEPT", s.approved, COLORS.Approved],
    ["REVIEW", s.review, COLORS.Review],
    ["REJECT", s.rejected, COLORS.Rejected]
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

/* Load Policy cutoff, Subgroup Fairness table, and Global Model Drivers */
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

/* Switch between top navigation views */
function showView(viewName) {
  const views = document.querySelectorAll(".view");
  for (let i = 0; i < views.length; i++) {
    views[i].className = views[i].id === "v-" + viewName ? "view active" : "view";
  }
  const btns = document.querySelectorAll(".nav-btn");
  for (let i = 0; i < btns.length; i++) {
    btns[i].className = btns[i].getAttribute("data-view") === viewName ? "nav-btn active" : "nav-btn";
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

/* Connect UI buttons and inputs once page loads */
function initWorkspace() {
  const navBtns = document.querySelectorAll(".nav-btn");
  for (let i = 0; i < navBtns.length; i++) {
    navBtns[i].onclick = function () {
      showView(this.getAttribute("data-view"));
    };
  }

  $("openSlip").onclick = openNewModal;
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

/* Start the workspace */
initWorkspace();
