/* ═══════════════════════════════════════════════════════
   MSAMO ATTORNEYS — docket.js
   Professional Legal Case Docket — Multi-entry capture
   Sections: Overview · Doctor Visits · Notes · Summons
             Court Dates · Settlement Offers · Timeline
═══════════════════════════════════════════════════════ */
"use strict";

const FIRM_ID  = "msamo";
const db       = window.db ?? null;
const $ = id   => document.getElementById(id);

/* ── STATE ── */
let client = null;
let saving = false;

/* ── UTILS ── */
const esc = str => String(str ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const safe = v => v === 0 ? "0" : (v ?? "—");
const fmtR = n => "R " + Number(n||0).toLocaleString("en-ZA",{minimumFractionDigits:2,maximumFractionDigits:2});

const fmtDate = d => {
  if (!d) return "";
  try { return new Intl.DateTimeFormat("en-ZA",{day:"2-digit",month:"short",year:"numeric"}).format(new Date(d)); }
  catch { return String(d); }
};
const fmtDateTime = d => {
  if (!d) return "";
  try { return new Intl.DateTimeFormat("en-ZA",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(new Date(d)); }
  catch { return String(d); }
};

const safeDate = val => {
  if (!val) return null;
  if (val?.toDate) { const d=val.toDate(); return isNaN(d)?null:d; }
  if (val instanceof Date) return isNaN(val)?null:val;
  const d = new Date(val); return isNaN(d)?null:d;
};
const daysFromNow = d => { const s=x=>{const r=new Date(x);r.setHours(0,0,0,0);return r;}; return Math.round((s(d)-s(new Date()))/86400000); };

/* ── TOAST ── */
let toastTimer;
const showToast = (msg, type="success") => {
  const el = $("toast"); if (!el) return;
  el.textContent = msg; el.className = `toast show ${type}`;
  clearTimeout(toastTimer); toastTimer = setTimeout(()=>el.classList.remove("show"), 3200);
};

/* ── GET CLIENT ID FROM URL ── */
const getClientId = () => {
  const p = new URLSearchParams(location.search);
  return p.get("id") || p.get("caseId") || null;
};

/* ── FIRESTORE LOAD ── */
const loadClient = async () => {
  const id = getClientId();
  if (!id) { showToast("No case ID provided — return to dashboard","error"); return; }
  if (!db)  { showToast("Database not connected","error"); return; }
  try {
    // Strategy 1: direct doc ID
    let snap = await db.collection("clients").doc(id).get();
    if (snap.exists) {
      client = snap.data(); client.id = snap.id;
    } else {
      // Strategy 2: match by firmId (all matters for this firm)
      const q1 = await db.collection("clients")
        .where("firmId","==",FIRM_ID)
        .limit(2000).get();
      let found = null;
      q1.forEach(d => {
        const data = d.data();
        // Match by doc id, case.no, or URL-encoded version
        const docId = d.id;
        const caseNo = data.case?.no || "";
        const encoded = encodeURIComponent(caseNo);
        if (docId === id || caseNo === id || encoded === id ||
            docId === decodeURIComponent(id) || caseNo === decodeURIComponent(id)) {
          found = { ...data, id: docId };
        }
      });
      if (!found) {
        showToast("Case not found. Check the URL or return to dashboard.","error");
        setTimeout(()=>{ window.location.href="dashboard.html"; }, 3000);
        return;
      }
      client = found;
    }
    // Ensure all section arrays exist
    ["drVisits","caseNotes","summons","courtDates","settlementOffers","timeline"].forEach(k => {
      if (!Array.isArray(client[k])) client[k] = [];
    });
    renderDocket();
  } catch (e) {
    console.error("Load error:",e);
    showToast("Error loading case: " + e.message,"error");
  }
};

/* ── FIRESTORE SAVE ── */
const saveClient = async () => {
  if (!db || !client || saving) return;
  saving = true;
  try {
    client.updatedAt = new Date().toISOString();
    await db.collection("clients").doc(client.id).set(client);
  } catch (e) { console.error("Save error:",e); showToast("Save failed","error"); }
  finally { saving = false; }
};

/* ══════════════════════════════════════
   RENDER DOCKET
══════════════════════════════════════ */
const renderDocket = () => {
  if (!client) return;
  renderHeader();
  renderKPIs();
  renderOverview();
  renderDrVisits();
  renderNotes();
  renderSummons();
  renderCourt();
  renderOffers();
  renderFullTimeline();
  updateSectionCounts();
};

/* ── HEADER ── */
const renderHeader = () => {
  const c = client;
  if ($("docketRef"))    $("docketRef").textContent = `REF: ${safe(c.case?.no)}  ·  RAF REF: ${safe(c.case?.rafRefNo)}`;
  if ($("docketName"))   $("docketName").textContent = safe(c.name);
  if ($("docketBranch")) $("docketBranch").textContent = safe(c.branch);
  if ($("docketType"))   $("docketType").textContent = safe(c.case?.name);
  if ($("docketLawyer")) $("docketLawyer").textContent = safe(c.case?.lawyer);
  const statusEl = $("docketStatus");
  if (statusEl) {
    const s = (c.case?.status || "Open").toLowerCase();
    statusEl.textContent = c.case?.status || "Open";
    statusEl.className = `docket-status ${s}`;
  }
  if ($("userAvatar"))      $("userAvatar").textContent = (localStorage.getItem("userName")||"A").charAt(0).toUpperCase();
  if ($("sidebarUserName")) $("sidebarUserName").textContent = localStorage.getItem("userName")||"Attorney";
  if ($("sidebarUserRole")) $("sidebarUserRole").textContent = localStorage.getItem("userRole")||"Attorney";
  document.title = `${c.name} — Case Docket | Msamo Attorneys`;
};

/* ── KPIs ── */
const renderKPIs = () => {
  const c = client;
  if ($("kpiDrVisits"))  $("kpiDrVisits").textContent  = (c.drVisits||[]).length;
  if ($("kpiNotes"))     $("kpiNotes").textContent     = (c.caseNotes||[]).length;
  if ($("kpiSummons"))   $("kpiSummons").textContent   = (c.summons||[]).length;
  if ($("kpiCourt"))     $("kpiCourt").textContent     = (c.courtDates||[]).length;
  if ($("kpiOffers"))    $("kpiOffers").textContent    = (c.settlementOffers||[]).length;
  const opened = safeDate(c.case?.fileOpenedDate);
  if ($("kpiDaysOpen") && opened) {
    const days = Math.floor((new Date() - opened) / 86400000);
    $("kpiDaysOpen").textContent = days >= 0 ? days : "—";
  }
};

/* ── OVERVIEW ── */
const renderOverview = () => {
  const c = client;

  /* client fields */
  const clientFields = [
    ["Full Name",       c.name],
    ["Contact",         c.contact],
    ["ID Number",       c.idNumber],
    ["Passport",        c.passportNo],
    ["Gender",          c.gender],
    ["Age",             c.age],
    ["Marital Status",  c.maritalStatus],
    ["Spouse",          c.spouse],
    ["Address",         c.address],
  ];
  const clientEl = $("overviewClient");
  if (clientEl) clientEl.innerHTML = clientFields.filter(([,v])=>v).map(([k,v])=>`
    <div class="docket-field-row">
      <span class="df-key">${esc(k)}</span>
      <span class="df-val">${esc(String(v))}</span>
    </div>`).join("");

  /* case fields */
  const caseFields = [
    ["Case Type",        c.case?.name],
    ["Ref No",           c.case?.no],
    ["RAF Ref No",       c.case?.rafRefNo],
    ["Link No",          c.case?.linkNo],
    ["Nature of Claimant", c.case?.natureOfClaimant],
    ["Vehicle Reg",      c.case?.vehicleReg],
    ["Date File Opened", c.case?.fileOpenedDate ? fmtDate(c.case.fileOpenedDate) : null],
    ["Date of Accident", c.case?.accidentDate   ? fmtDate(c.case.accidentDate)   : null],
    ["Status",           c.case?.status],
    ["Assigned To",      c.case?.lawyer],
  ];
  const caseEl = $("overviewCase");
  if (caseEl) caseEl.innerHTML = caseFields.filter(([,v])=>v).map(([k,v])=>`
    <div class="docket-field-row">
      <span class="df-key">${esc(k)}</span>
      <span class="df-val">${esc(String(v))}</span>
    </div>`).join("");

  /* RAF Prescription alert */
  const rxAlert = $("rxAlert");
  if (rxAlert && (c.case?.name||"").toUpperCase() === "RAF" && c.case?.accidentDate) {
    const acc = safeDate(c.case.accidentDate);
    if (acc) {
      const exp = new Date(acc); exp.setFullYear(exp.getFullYear()+3);
      const days = Math.ceil((exp - new Date()) / 86400000);
      if (days <= 90) {
        rxAlert.classList.remove("hidden");
        rxAlert.innerHTML = `
          <div class="rx-alert-icon">${days<=0?"💀":"🚨"}</div>
          <div class="rx-alert-body">
            <div class="rx-alert-title">${days<=0?"RAF PRESCRIPTION EXPIRED":"RAF PRESCRIPTION ALERT"}</div>
            <div class="rx-alert-sub">${days<=0
              ? `Prescription expired ${Math.abs(days)} days ago. Urgent legal action required.`
              : `${days} days remaining before 3-year prescription expires on ${fmtDate(exp)}. Act immediately.`
            }</div>
          </div>`;
      } else {
        rxAlert.classList.add("hidden");
      }
    }
  }

  /* Next appointment */
  const apptEl = $("nextApptContent");
  if (apptEl) {
    const apptDate = safeDate(c.case?.nextAppt);
    if (apptDate) {
      const n = daysFromNow(apptDate);
      const label = n===0?"TODAY":n===1?"TOMORROW":n>1?`IN ${n} DAYS`:"OVERDUE";
      apptEl.innerHTML = `<div class="appt-card-content">
        <div><div class="appt-label">${esc(label)}</div><div class="appt-date-big">${esc(fmtDateTime(apptDate))}</div></div>
      </div>`;
    } else {
      apptEl.innerHTML = `<div class="no-appt">No upcoming appointment scheduled. Set one in the form or via a Doctor Visit entry.</div>`;
    }
  }

  /* Notes history — show ALL notes from both sources */
  const notesEl = $("overviewNotesHistory");
  if (notesEl) {
    // Collect from legacy flat notes (c.notes = [{t, text, at, by}])
    const legacyNotes = (c.notes||[]).map(n=>({
      text: (n.t||n.text||"").trim(),
      at: n.at||n.date||c.createdAt||"",
      by: n.by||"",
      source: "note"
    })).filter(n=>n.text);

    // Collect from docket case notes (c.caseNotes = [{text, date, capturedAt, by, type}])
    const docketNotes = (c.caseNotes||[]).map(n=>({
      text: (n.text||n.t||"").trim(),
      at: n.capturedAt||n.date||"",
      by: n.by||"",
      type: n.type||"Note",
      urgency: n.urgency||"Normal",
      source: "docket"
    })).filter(n=>n.text);

    const allNotes = [...legacyNotes, ...docketNotes]
      .sort((a,b)=>new Date(b.at||0)-new Date(a.at||0));

    if (!allNotes.length) {
      notesEl.innerHTML = `<div style="color:#94A3B8;font-size:13px;font-style:italic;padding:12px 0">No notes recorded yet. Use the Case Notes section to add timestamped notes.</div>`;
    } else {
      notesEl.innerHTML = allNotes.map(n=>`
        <div style="border-left:3px solid ${n.urgency==='Critical'?'#DC2626':n.urgency==='Urgent'?'#F59E0B':'#C87F1E'};
             padding:10px 14px;margin-bottom:10px;background:#FAFBFC;border-radius:0 8px 8px 0;border:1px solid #E2E8F0;border-left-width:3px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:12px">
            <span style="font-size:11px;font-weight:800;color:#64748B;text-transform:uppercase;letter-spacing:0.4px">
              ${n.type||'Note'}${n.urgency&&n.urgency!=='Normal'?` · <span style="color:#DC2626">${n.urgency}</span>`:''}
            </span>
            <span style="font-size:11px;color:#94A3B8;white-space:nowrap">${fmtDate(n.at)}${n.by?' · '+esc(n.by):''}</span>
          </div>
          <div style="font-size:13.5px;color:#1E293B;font-weight:600;line-height:1.55;white-space:pre-wrap">${esc(n.text)}</div>
        </div>`).join("");
    }
  }
};

/* ══════════════════════════════════════
   SECTION: DOCTOR VISITS
══════════════════════════════════════ */
const renderDrVisits = () => {
  const list = $("drVisitList"); if (!list) return;
  const visits = (client.drVisits||[]).slice().sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
  if ($("medCount")) $("medCount").textContent = visits.length;
  if (!visits.length) {
    list.innerHTML = `<div class="entry-empty"><div class="entry-empty-icon">🩺</div><div class="entry-empty-msg">No doctor visits recorded yet</div><div class="entry-empty-sub">Click "+ Add Doctor Visit" to capture the first medical record for this matter</div></div>`;
    return;
  }
  list.innerHTML = visits.map((v,i) => `
    <div class="entry-card">
      <div class="entry-card-head">
        <div class="entry-card-title">🩺 ${esc(v.doctor||"Doctor Visit")}</div>
        <div class="entry-card-meta">
          <span class="entry-date">${esc(fmtDate(v.date))}</span>
          ${v.hospital?`<span class="entry-by">${esc(v.hospital)}</span>`:""}
          ${v.fitWork?`<span class="entry-status ${v.fitWork==="Yes"?"es-accepted":"es-rejected"}">Fit for work: ${esc(v.fitWork)}</span>`:""}
        </div>
      </div>
      <div class="entry-card-body">
        ${v.speciality?`<div class="entry-field"><span class="ef-key">Speciality</span><span class="ef-val">${esc(v.speciality)}</span></div>`:""}
        ${v.fund?`<div class="entry-field"><span class="ef-key">Fund / Medical Aid</span><span class="ef-val">${esc(v.fund)}</span></div>`:""}
        ${v.nextVisit?`<div class="entry-field"><span class="ef-key">Next Visit</span><span class="ef-val">${esc(fmtDate(v.nextVisit))}</span></div>`:""}
        ${v.by?`<div class="entry-field"><span class="ef-key">Captured By</span><span class="ef-val">${esc(v.by)}</span></div>`:""}
        ${v.findings?`<div class="entry-field" style="grid-column:1/-1"><span class="ef-key">Findings / Diagnosis</span><span class="ef-val long">${esc(v.findings)}</span></div>`:""}
        ${v.treatment?`<div class="entry-field" style="grid-column:1/-1"><span class="ef-key">Treatment / Medication</span><span class="ef-val long">${esc(v.treatment)}</span></div>`:""}
      </div>
      <div class="entry-card-foot"><button class="entry-delete-btn" data-type="drVisit" data-i="${i}">🗑 Delete</button></div>
    </div>`).join("");
  attachDeleteBtns(list,"drVisit","drVisits",renderDrVisits);
};

const saveDrVisit = async () => {
  const date      = $("drDate")?.value?.trim();
  const doctor    = $("drName")?.value?.trim();
  const hospital  = $("drHospital")?.value?.trim();
  if (!date||!doctor||!hospital) { showToast("Date, Doctor and Hospital are required","error"); return; }
  const entry = {
    date, doctor, hospital,
    speciality: $("drSpec")?.value?.trim()||"",
    nextVisit:  $("drNext")?.value?.trim()||"",
    fund:       $("drFund")?.value?.trim()||"",
    findings:   $("drFindings")?.value?.trim()||"",
    treatment:  $("drTreatment")?.value?.trim()||"",
    by:         $("drBy")?.value?.trim()||(localStorage.getItem("userName")||"Attorney"),
    fitWork:    $("drFitWork")?.value||"",
    capturedAt: new Date().toISOString(),
  };
  if (!client.drVisits) client.drVisits = [];
  client.drVisits.push(entry);
  if (entry.nextVisit) client.case.nextAppt = entry.nextVisit; // auto-update next appt
  await saveClient();
  toggleForm("drVisitForm", false);
  $("drDate").value=$("drName").value=$("drHospital").value=$("drSpec").value=$("drNext").value=$("drFund").value=$("drFindings").value=$("drTreatment").value=$("drBy").value="";
  $("drFitWork").value="";
  renderDrVisits(); renderKPIs(); renderOverview(); renderFullTimeline();
  showToast("✅ Doctor visit saved");
};

/* ══════════════════════════════════════
   SECTION: CASE NOTES
══════════════════════════════════════ */
const renderNotes = () => {
  const list = $("noteList"); if (!list) return;
  const notes = (client.caseNotes||[]).slice().sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
  if ($("notesCount")) $("notesCount").textContent = notes.length;
  if (!notes.length) {
    list.innerHTML = `<div class="entry-empty"><div class="entry-empty-icon">📝</div><div class="entry-empty-msg">No case notes yet</div><div class="entry-empty-sub">Every communication, instruction, and update should be captured here with a timestamp and author</div></div>`;
    return;
  }
  list.innerHTML = notes.map((n,i) => {
    const urgClass = n.urgency==="Critical"?"es-critical":n.urgency==="Urgent"?"es-urgent":"";
    return `<div class="entry-card${n.urgency==="Critical"?" entry-card-critical":""}">
      <div class="entry-card-head">
        <div class="entry-card-title">📝 ${esc(n.type||"Note")} ${urgClass?`<span class="entry-status ${urgClass}">${esc(n.urgency)}</span>`:""}</div>
        <div class="entry-card-meta">
          <span class="entry-date">${esc(fmtDate(n.date))}</span>
          ${n.by?`<span class="entry-by">${esc(n.by)}</span>`:""}
          ${n.followUp&&n.followUp!=="No"?`<span class="entry-status es-received">Follow-up: ${esc(n.followUp)}</span>`:""}
        </div>
      </div>
      <div class="entry-card-body" style="grid-template-columns:1fr">
        <div class="entry-field"><span class="ef-val long">${esc(n.text||"")}</span></div>
      </div>
      <div class="entry-card-foot"><button class="entry-delete-btn" data-type="note" data-i="${i}">🗑 Delete</button></div>
    </div>`;
  }).join("");
  attachDeleteBtns(list,"note","caseNotes",renderNotes);
};

const saveNote = async () => {
  const date = $("noteDate")?.value?.trim();
  const text = $("noteText")?.value?.trim();
  const by   = $("noteBy")?.value?.trim();
  if (!date||!text||!by) { showToast("Date, Note text and Captured By are required","error"); return; }
  const entry = {
    date, text, by,
    type:      $("noteType")?.value||"Progress",
    urgency:   $("noteUrgency")?.value||"Normal",
    followUp:  $("noteFollowUp")?.value||"No",
    capturedAt: new Date().toISOString(),
  };
  if (!client.caseNotes) client.caseNotes = [];
  client.caseNotes.push(entry);
  await saveClient();
  toggleForm("noteForm", false);
  $("noteDate").value=$("noteText").value=$("noteBy").value="";$("noteType").value="Progress";$("noteUrgency").value="Normal";$("noteFollowUp").value="No";
  renderNotes(); renderKPIs(); renderFullTimeline();
  showToast("✅ Note saved");
};

/* ══════════════════════════════════════
   SECTION: SUMMONS
══════════════════════════════════════ */
const renderSummons = () => {
  const list = $("summonsList"); if (!list) return;
  const items = (client.summons||[]).slice().sort((a,b)=>new Date(b.issued||0)-new Date(a.issued||0));
  if ($("summonsCount")) $("summonsCount").textContent = items.length;
  if (!items.length) {
    list.innerHTML = `<div class="entry-empty"><div class="entry-empty-icon">📄</div><div class="entry-empty-msg">No summons recorded</div><div class="entry-empty-sub">Track every summons issued, served, and its return date</div></div>`;
    return;
  }
  list.innerHTML = items.map((s,i) => {
    const sc = s.status==="Served"?"es-served":s.status==="Issued"?"es-issued":s.status==="Returned"?"es-returned":"es-received";
    return `<div class="entry-card">
      <div class="entry-card-head">
        <div class="entry-card-title">📄 Summons ${s.number?`— ${esc(s.number)}`:""}</div>
        <div class="entry-card-meta">
          <span class="entry-date">Issued: ${esc(fmtDate(s.issued))}</span>
          <span class="entry-status ${sc}">${esc(s.status||"Issued")}</span>
        </div>
      </div>
      <div class="entry-card-body">
        ${s.served?`<div class="entry-field"><span class="ef-key">Date Served</span><span class="ef-val">${esc(fmtDate(s.served))}</span></div>`:""}
        ${s.returnDate?`<div class="entry-field"><span class="ef-key">Return Date</span><span class="ef-val">${esc(fmtDate(s.returnDate))}</span></div>`:""}
        ${s.court?`<div class="entry-field"><span class="ef-key">Court</span><span class="ef-val">${esc(s.court)}</span></div>`:""}
        ${s.defendant?`<div class="entry-field"><span class="ef-key">Defendant</span><span class="ef-val">${esc(s.defendant)}</span></div>`:""}
        ${s.servedBy?`<div class="entry-field"><span class="ef-key">Sheriff</span><span class="ef-val">${esc(s.servedBy)}</span></div>`:""}
        ${s.notes?`<div class="entry-field" style="grid-column:1/-1"><span class="ef-key">Notes</span><span class="ef-val long">${esc(s.notes)}</span></div>`:""}
      </div>
      <div class="entry-card-foot"><button class="entry-delete-btn" data-type="summons" data-i="${i}">🗑 Delete</button></div>
    </div>`;
  }).join("");
  attachDeleteBtns(list,"summons","summons",renderSummons);
};

const saveSummons = async () => {
  const issued = $("sumIssued")?.value?.trim();
  const ret    = $("sumReturn")?.value?.trim();
  if (!issued||!ret) { showToast("Date Issued and Return Date are required","error"); return; }
  const entry = {
    issued, returnDate: ret,
    served:     $("sumServed")?.value?.trim()||"",
    number:     $("sumNumber")?.value?.trim()||"",
    court:      $("sumCourt")?.value?.trim()||"",
    defendant:  $("sumDefendant")?.value?.trim()||"",
    status:     $("sumStatus")?.value||"Issued",
    servedBy:   $("sumServedBy")?.value?.trim()||"",
    notes:      $("sumNotes")?.value?.trim()||"",
    capturedAt: new Date().toISOString(),
  };
  if (!client.summons) client.summons = [];
  client.summons.push(entry);
  await saveClient();
  toggleForm("summonsForm", false);
  ["sumIssued","sumServed","sumReturn","sumNumber","sumCourt","sumDefendant","sumServedBy","sumNotes"].forEach(id=>{const el=$(id);if(el)el.value="";});
  $("sumStatus").value="Issued";
  renderSummons(); renderKPIs(); renderFullTimeline();
  showToast("✅ Summons saved");
};

/* ══════════════════════════════════════
   SECTION: COURT DATES
══════════════════════════════════════ */
const renderCourt = () => {
  const list = $("courtList"); if (!list) return;
  const items = (client.courtDates||[]).slice().sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
  if ($("courtCount")) $("courtCount").textContent = items.length;
  if (!items.length) {
    list.innerHTML = `<div class="entry-empty"><div class="entry-empty-icon">⚖️</div><div class="entry-empty-msg">No court dates recorded</div><div class="entry-empty-sub">Record every hearing, conference, and judgment — including the outcome and next steps</div></div>`;
    return;
  }
  list.innerHTML = items.map((c,i) => {
    const oc = c.outcome==="Judgment in Favour"?"es-accepted":c.outcome==="Judgment Against"?"es-rejected":c.outcome==="Settled"?"es-settled":c.outcome==="Pending"?"es-pending":"es-received";
    return `<div class="entry-card">
      <div class="entry-card-head">
        <div class="entry-card-title">⚖️ ${esc(c.type||"Court Hearing")}</div>
        <div class="entry-card-meta">
          <span class="entry-date">${esc(fmtDateTime(c.date))}</span>
          ${c.outcome?`<span class="entry-status ${oc}">${esc(c.outcome)}</span>`:""}
        </div>
      </div>
      <div class="entry-card-body">
        ${c.venue?`<div class="entry-field"><span class="ef-key">Court / Venue</span><span class="ef-val">${esc(c.venue)}</span></div>`:""}
        ${c.judge?`<div class="entry-field"><span class="ef-key">Presiding Officer</span><span class="ef-val">${esc(c.judge)}</span></div>`:""}
        ${c.next?`<div class="entry-field"><span class="ef-key">Next Court Date</span><span class="ef-val">${esc(fmtDate(c.next))}</span></div>`:""}
        ${c.by?`<div class="entry-field"><span class="ef-key">Captured By</span><span class="ef-val">${esc(c.by)}</span></div>`:""}
        ${c.notes?`<div class="entry-field" style="grid-column:1/-1"><span class="ef-key">Notes / Orders Made</span><span class="ef-val long">${esc(c.notes)}</span></div>`:""}
      </div>
      <div class="entry-card-foot"><button class="entry-delete-btn" data-type="court" data-i="${i}">🗑 Delete</button></div>
    </div>`;
  }).join("");
  attachDeleteBtns(list,"court","courtDates",renderCourt);
};

const saveCourt = async () => {
  const date  = $("courtDate")?.value?.trim();
  const venue = $("courtVenue")?.value?.trim();
  if (!date||!venue) { showToast("Court Date and Venue are required","error"); return; }
  const entry = {
    date, venue,
    judge:   $("courtJudge")?.value?.trim()||"",
    type:    $("courtType")?.value||"",
    outcome: $("courtOutcome")?.value||"Pending",
    next:    $("courtNext")?.value?.trim()||"",
    notes:   $("courtNotes")?.value?.trim()||"",
    by:      $("courtBy")?.value?.trim()||(localStorage.getItem("userName")||"Attorney"),
    capturedAt: new Date().toISOString(),
  };
  if (!client.courtDates) client.courtDates = [];
  client.courtDates.push(entry);
  if (entry.next) client.case.nextAppt = entry.next;
  await saveClient();
  toggleForm("courtForm", false);
  ["courtDate","courtVenue","courtJudge","courtNext","courtNotes","courtBy"].forEach(id=>{const el=$(id);if(el)el.value="";});
  $("courtOutcome").value="Pending";
  renderCourt(); renderKPIs(); renderOverview(); renderFullTimeline();
  showToast("✅ Court date saved");
};

/* ══════════════════════════════════════
   SECTION: SETTLEMENT OFFERS
══════════════════════════════════════ */
const renderOffers = () => {
  const list = $("offerList"); if (!list) return;
  const items = (client.settlementOffers||[]).slice().sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
  if ($("offersCount")) $("offersCount").textContent = items.length;

  /* summary strip */
  const strip = $("settlementStrip");
  if (strip) {
    const total    = items.reduce((s,x)=>s+Number(x.amount||0),0);
    const accepted = items.filter(x=>x.status==="Accepted");
    const highest  = items.length ? Math.max(...items.map(x=>Number(x.amount||0))) : 0;
    const latest   = items.length ? items[0] : null;
    strip.innerHTML = `
      <div class="stl-strip-item"><div class="stl-strip-key">Offers Received</div><div class="stl-strip-val">${items.length}</div></div>
      <div class="stl-strip-item"><div class="stl-strip-key">Total Value</div><div class="stl-strip-val">${fmtR(total)}</div></div>
      <div class="stl-strip-item"><div class="stl-strip-key">Highest Offer</div><div class="stl-strip-val">${fmtR(highest)}</div></div>
      <div class="stl-strip-item"><div class="stl-strip-key">Accepted</div><div class="stl-strip-val">${accepted.length}</div></div>
      <div class="stl-strip-item"><div class="stl-strip-key">Latest Status</div><div class="stl-strip-val" style="font-size:1rem">${latest?esc(latest.status):"—"}</div></div>`;
  }

  if (!items.length) {
    list.innerHTML = `<div class="entry-empty"><div class="entry-empty-icon">💰</div><div class="entry-empty-msg">No settlement offers recorded</div><div class="entry-empty-sub">Record every offer received, counter-offer made, and the final outcome</div></div>`;
    return;
  }
  list.innerHTML = items.map((o,i) => {
    const sc = o.status==="Accepted"?"es-accepted":o.status==="Rejected"?"es-rejected":o.status==="Counter-offered"?"es-counter":"es-received";
    return `<div class="entry-card">
      <div class="entry-card-head">
        <div class="entry-card-title">💰 ${fmtR(o.amount)}</div>
        <div class="entry-card-meta">
          <span class="entry-date">${esc(fmtDate(o.date))}</span>
          <span class="entry-status ${sc}">${esc(o.status||"Received")}</span>
        </div>
      </div>
      <div class="entry-card-body">
        ${o.offeredBy?`<div class="entry-field"><span class="ef-key">Offered By</span><span class="ef-val">${esc(o.offeredBy)}</span></div>`:""}
        ${o.deadline?`<div class="entry-field"><span class="ef-key">Response Deadline</span><span class="ef-val">${esc(fmtDate(o.deadline))}</span></div>`:""}
        ${o.counterAmount?`<div class="entry-field"><span class="ef-key">Counter-offer</span><span class="ef-val">${fmtR(o.counterAmount)}</span></div>`:""}
        ${o.recommendation?`<div class="entry-field"><span class="ef-key">Attorney Rec.</span><span class="ef-val">${esc(o.recommendation)}</span></div>`:""}
        ${o.capturedBy?`<div class="entry-field"><span class="ef-key">Captured By</span><span class="ef-val">${esc(o.capturedBy)}</span></div>`:""}
        ${o.notes?`<div class="entry-field" style="grid-column:1/-1"><span class="ef-key">Conditions / Details</span><span class="ef-val long">${esc(o.notes)}</span></div>`:""}
      </div>
      <div class="entry-card-foot"><button class="entry-delete-btn" data-type="offer" data-i="${i}">🗑 Delete</button></div>
    </div>`;
  }).join("");
  attachDeleteBtns(list,"offer","settlementOffers",renderOffers);
};

const saveOffer = async () => {
  const date   = $("offerDate")?.value?.trim();
  const amount = Number($("offerAmount")?.value||0);
  const status = $("offerStatus")?.value;
  if (!date||!amount||!status) { showToast("Date, Amount and Status are required","error"); return; }
  const entry = {
    date, amount, status,
    offeredBy:      $("offerBy")?.value?.trim()||"",
    deadline:       $("offerDeadline")?.value?.trim()||"",
    counterAmount:  Number($("offerCounter")?.value||0)||0,
    notes:          $("offerNotes")?.value?.trim()||"",
    recommendation: $("offerRec")?.value||"",
    capturedBy:     $("offerCapturedBy")?.value?.trim()||(localStorage.getItem("userName")||"Attorney"),
    capturedAt:     new Date().toISOString(),
  };
  if (!client.settlementOffers) client.settlementOffers = [];
  client.settlementOffers.push(entry);
  await saveClient();
  toggleForm("offerForm", false);
  ["offerDate","offerAmount","offerBy","offerDeadline","offerCounter","offerNotes","offerCapturedBy"].forEach(id=>{const el=$(id);if(el)el.value="";});
  $("offerStatus").value="Received";$("offerRec").value="";
  renderOffers(); renderKPIs(); renderFullTimeline();
  showToast("✅ Settlement offer saved");
};

/* ══════════════════════════════════════
   FULL TIMELINE
══════════════════════════════════════ */
const renderFullTimeline = () => {
  const wrap = $("fullTimeline"); if (!wrap) return;
  const c = client;
  const items = [];

  /* Collect all entries with section tag */
  (c.drVisits||[]).forEach(v => items.push({
    date: v.date, section:"Doctor Visit",
    title: `Dr. ${v.doctor||"?"} — ${v.hospital||"?"}`,
    detail: v.findings||"", by: v.by||""
  }));
  (c.caseNotes||[]).forEach(n => items.push({
    date: n.date, section:"Case Note",
    title: `${n.type||"Note"}${n.urgency&&n.urgency!=="Normal"?` [${n.urgency}]`:""}`,
    detail: n.text||"", by: n.by||"", urgent: n.urgency==="Critical"||n.urgency==="Urgent"
  }));
  (c.summons||[]).forEach(s => items.push({
    date: s.issued, section:"Summons",
    title: `Summons — ${s.status||"Issued"}${s.court?` at ${s.court}`:""}`,
    detail: s.notes||"", by:""
  }));
  (c.courtDates||[]).forEach(d => items.push({
    date: d.date, section:"Court Date",
    title: `${d.type||"Court Hearing"} — ${d.outcome||"Pending"}`,
    detail: d.notes||"", by: d.by||""
  }));
  (c.settlementOffers||[]).forEach(o => items.push({
    date: o.date, section:"Settlement",
    title: `Offer ${fmtR(o.amount)} — ${o.status||"Received"}`,
    detail: o.notes||"", by: o.capturedBy||""
  }));
  /* legacy timeline entries */
  (c.timeline||[]).forEach(t => items.push({
    date: t.date||t.at, section: t.type||"Timeline",
    title: t.type||"Update", detail: t.desc||t.message||"", urgent: t.urgent==="Yes"
  }));

  const sorted = items.sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
  if ($("timelineTotal")) $("timelineTotal").textContent = sorted.length;

  if (!sorted.length) {
    wrap.innerHTML = `<div class="entry-empty"><div class="entry-empty-icon">🕐</div><div class="entry-empty-msg">No history yet</div><div class="entry-empty-sub">Every doctor visit, note, summons, court date, and settlement offer appears here chronologically</div></div>`;
    return;
  }
  wrap.innerHTML = sorted.map(item => `
    <div class="timeline-item${item.urgent?" urgent":""}">
      <div class="tl-section-tag">${esc(item.section)}</div>
      <div class="tl-top">
        <div class="tl-left"><span class="tl-type">${esc(item.title)}</span></div>
        <span class="tl-date">${esc(fmtDate(item.date))}</span>
      </div>
      ${item.detail?`<div class="tl-desc">${esc(item.detail)}</div>`:""}
      ${item.by?`<div class="tl-foot"><span style="font-size:11px;color:var(--muted)">👤 ${esc(item.by)}</span></div>`:""}
    </div>`).join("");
};

/* ── SHARED: SECTION COUNTS ── */
const updateSectionCounts = () => {
  if ($("medCount"))     $("medCount").textContent     = (client.drVisits||[]).length;
  if ($("notesCount"))   $("notesCount").textContent   = (client.caseNotes||[]).length;
  if ($("summonsCount")) $("summonsCount").textContent = (client.summons||[]).length;
  if ($("courtCount"))   $("courtCount").textContent   = (client.courtDates||[]).length;
  if ($("offersCount"))  $("offersCount").textContent  = (client.settlementOffers||[]).length;
};

/* ── SHARED: DELETE ── */
const attachDeleteBtns = (container, type, arrayKey, rerenderFn) => {
  container.querySelectorAll(`[data-type="${type}"]`).forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this entry? This cannot be undone.")) return;
      const idx = Number(btn.dataset.i);
      const arr = (client[arrayKey]||[]).slice().sort((a,b)=>new Date(b.date||b.issued||0)-new Date(a.date||a.issued||0));
      const target = arr[idx];
      client[arrayKey] = (client[arrayKey]||[]).filter(x=>x!==target);
      await saveClient(); rerenderFn(); renderKPIs(); renderFullTimeline();
      showToast("Entry deleted");
    });
  });
};

/* ── SHARED: TOGGLE INLINE FORM ── */
const toggleForm = (formId, show) => {
  const el = $(formId); if (!el) return;
  if (show) { el.classList.remove("hidden"); el.scrollIntoView({behavior:"smooth",block:"nearest"}); }
  else el.classList.add("hidden");
};

/* ── SECTION SWITCHING ── */
const showSection = which => {
  document.querySelectorAll(".docket-section").forEach(s=>s.classList.remove("active"));
  const target = $(`sec-${which}`); if (target) target.classList.add("active");
  document.querySelectorAll(".nav-btn[data-section]").forEach(b=>b.classList.remove("active"));
  document.querySelector(`.nav-btn[data-section="${which}"]`)?.classList.add("active");
};

/* ══════════════════════════════════════
   INIT
══════════════════════════════════════ */
document.addEventListener("DOMContentLoaded", async () => {
  /* Sidebar section nav */
  document.querySelectorAll(".nav-btn[data-section]").forEach(btn => {
    btn.addEventListener("click", () => showSection(btn.dataset.section));
  });

  /* Quick capture row */
  document.querySelectorAll(".qcap-btn[data-section]").forEach(btn => {
    btn.addEventListener("click", () => {
      showSection(btn.dataset.section);
      /* auto-open the form */
      const formMap = { medical:"drVisitForm", notes:"noteForm", summons:"summonsForm", court:"courtForm", settlement:"offerForm" };
      if (formMap[btn.dataset.section]) toggleForm(formMap[btn.dataset.section], true);
    });
  });

  /* Back button */
  $("navBack")?.addEventListener("click", () => { window.location.href = "dashboard.html"; });

  /* Add buttons */
  $("addDrVisitBtn")?.addEventListener("click", () => toggleForm("drVisitForm", true));
  $("drVisitCancel")?.addEventListener("click", () => toggleForm("drVisitForm", false));
  $("drVisitSave")?.addEventListener("click", saveDrVisit);

  $("addNoteBtn")?.addEventListener("click", () => toggleForm("noteForm", true));
  $("noteCancel")?.addEventListener("click", () => toggleForm("noteForm", false));
  $("noteSave")?.addEventListener("click", saveNote);

  $("addSummonsBtn")?.addEventListener("click", () => toggleForm("summonsForm", true));
  $("summonsCancel")?.addEventListener("click", () => toggleForm("summonsForm", false));
  $("summonsSave")?.addEventListener("click", saveSummons);

  $("addCourtBtn")?.addEventListener("click", () => toggleForm("courtForm", true));
  $("courtCancel")?.addEventListener("click", () => toggleForm("courtForm", false));
  $("courtSave")?.addEventListener("click", saveCourt);

  $("addOfferBtn")?.addEventListener("click", () => toggleForm("offerForm", true));
  $("offerCancel")?.addEventListener("click", () => toggleForm("offerForm", false));
  $("offerSave")?.addEventListener("click", saveOffer);

  /* Edit matter button — goes back to dashboard with edit param */
  $("editMatterBtn")?.addEventListener("click", () => {
    window.location.href = `dashboard.html?edit=${client?.id||""}`;
  });

  /* Mobile sidebar */
  const sbar = document.querySelector(".sidebar");
  const overlay = $("sidebarOverlay");
  $("mobToggle")?.addEventListener("click", () => { sbar?.classList.toggle("mob-open"); overlay?.classList.toggle("hidden"); });
  overlay?.addEventListener("click", () => { sbar?.classList.remove("mob-open"); overlay.classList.add("hidden"); });

  /* Lock out */
  $("lockOutBtn")?.addEventListener("click", async () => {
    try { localStorage.clear(); sessionStorage.clear(); await firebase.auth().signOut(); window.location.replace("login.html"); }
    catch { alert("Logout failed"); }
  });

  /* Load client */
  await loadClient();
});
