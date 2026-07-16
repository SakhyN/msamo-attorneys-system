/* ═══════════════════════════════════════════════════════
   MSAMO ATTORNEYS — app.js v5 (Full SaaS)
   Sections: Dashboard · Matters · Branches · Settlements
             Reports · Automation · AI Assistant
   Author: SakhySisa IT Solutions
═══════════════════════════════════════════════════════ */
"use strict";

/* ─── CONFIG ─── */
const STORAGE_KEY  = "msamoData_v5";
const STL_KEY      = "msamoSettlements_v5";
const AUTO_LOG_KEY = "msamoAutoLog_v5";
const FIRM_ID      = "msamo";
const db           = window.db ?? null;

/* ─── STATE ─── */
const state = {
  clients: [],
  settlements: [],
  autoLog: [],
  branches: ["East London","Gcuwa","Komani","Cape Town","Qonce","Stekspruit","Gqeberha"],
  currentDetailId: null,
  editingId: null,
  currentView: "dashboard",
  clientFilter: "All",
  mattersFilter: "All",
  searchTerm: "",
  employeesCache: null,
  automationToggles: {
    prescription: true,
    stale: true,
    appointments: false,
    whatsapp: false,
    settlements: false
  }
};

/* ─── UTILS ─── */
const $   = id => document.getElementById(id);
const esc = str => String(str ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");
const safe = v  => v === 0 ? "0" : (v ?? "–");
const fmtR = n  => "R " + Number(n||0).toLocaleString("en-ZA",{minimumFractionDigits:2,maximumFractionDigits:2});
const debounce = (fn,ms=200) => { let t; return (...a) => { clearTimeout(t); t=setTimeout(()=>fn(...a),ms); }; };

/* ─── DATES ─── */
const safeDate = val => {
  if (!val) return null;
  if (val?.toDate) { const d=val.toDate(); return isNaN(d)?null:d; }
  if (val instanceof Date) return isNaN(val)?null:val;
  if (typeof val==="number") { const d=new Date(val); return isNaN(d)?null:d; }
  if (typeof val==="string") {
    const s=val.trim(); if (!s) return null;
    const m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
    if (m) return new Date(+m[3],+m[2]-1,+m[1],+m[4]||0,+m[5]||0);
    const d=new Date(s); return isNaN(d)?null:d;
  }
  return null;
};
const fmtDate = d => {
  if (!d) return "";
  try { return new Intl.DateTimeFormat("en-ZA",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(d); }
  catch { return new Date(d).toLocaleString(); }
};
const fmtDateShort = d => {
  if (!d) return "";
  try { return new Intl.DateTimeFormat("en-ZA",{day:"2-digit",month:"short",year:"numeric"}).format(d); }
  catch { return ""; }
};
const startOfDay = d => { const x=new Date(d); x.setHours(0,0,0,0); return x; };
const daysFromNow = d => Math.round((startOfDay(d)-startOfDay(new Date()))/86400000);
const apptLabel = d => { const n=daysFromNow(d); if(n===0) return "TODAY"; if(n===1) return "TOMORROW"; if(n>1) return `IN ${n} DAYS`; return "OVERDUE"; };
const pastMs = val => { const d=safeDate(val); if(!d) return 0; const ms=d.getTime(); return ms>Date.now()?0:ms; };

/* ─── LOCAL STORAGE ─── */
const saveLocal = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({clients:state.clients,branches:state.branches}));
    localStorage.setItem(STL_KEY, JSON.stringify(state.settlements));
    localStorage.setItem(AUTO_LOG_KEY, JSON.stringify(state.autoLog.slice(0,50)));
  } catch(e) { console.warn("LS write fail:",e); }
};
const loadLocal = () => {
  try {
    const d=JSON.parse(localStorage.getItem(STORAGE_KEY)||"{}");
    if(d.clients) state.clients=d.clients;
    if(d.branches) state.branches=d.branches;
    state.settlements=JSON.parse(localStorage.getItem(STL_KEY)||"[]");
    state.autoLog=JSON.parse(localStorage.getItem(AUTO_LOG_KEY)||"[]");
  } catch(e) { console.warn("LS read fail:",e); }
};

/* ─── UNDO / REDO ─── */
const hs = {stack:[[]],index:0};
const pushHistory = () => { hs.stack=hs.stack.slice(0,hs.index+1); hs.stack.push(JSON.parse(JSON.stringify(state.clients))); hs.index=hs.stack.length-1; };
const undo = () => { if(hs.index>0){ hs.index--; state.clients=JSON.parse(JSON.stringify(hs.stack[hs.index])); renderAll(); saveLocal(); showToast("↩️ Undo"); } };
const redo = () => { if(hs.index<hs.stack.length-1){ hs.index++; state.clients=JSON.parse(JSON.stringify(hs.stack[hs.index])); renderAll(); saveLocal(); showToast("↪️ Redo"); } };

/* ─── TOAST ─── */
let toastTimer;
const showToast = (msg="Saved",type="success") => {
  const el=$("toast"); if(!el) return;
  el.textContent=msg; el.className=`toast show ${type}`;
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove("show"),3200);
};

/* ─── TIMELINE ─── */
const ensureTL = c => { if(!Array.isArray(c.timeline)) c.timeline=[]; return c.timeline; };
const addTL = (c,type,msg) => ensureTL(c).unshift({type,message:msg,at:new Date().toISOString()});

/* ════════════════════════════════════
   DASHBOARD DATA
════════════════════════════════════ */
const getUpcoming = () => {
  const now=new Date();
  return state.clients.map(c=>({c,w:safeDate(c.case?.nextAppt)}))
    .filter(x=>x.w instanceof Date&&!isNaN(x.w)&&x.w>=now)
    .sort((a,b)=>a.w-b.w).slice(0,10);
};
const getRecentNotes = () => {
  const map=new Map();
  state.clients.forEach(c=>{
    (c.notes||[]).forEach(n=>{
      const ms=pastMs(n.at||n.date),text=(n.t||n.text||"").trim();
      if(!text||!ms) return;
      const key=String(c.id||c.case?.no);
      if(!map.has(key)||ms>map.get(key).ms) map.set(key,{c,at:safeDate(n.at||n.date),ms,text});
    });
  });
  return [...map.values()].sort((a,b)=>b.ms-a.ms).slice(0,12);
};
const getStale = () => {
  const now=new Date();
  return state.clients.map(c=>{
    const dates=[safeDate(c.updatedAt),safeDate(c.createdAt),safeDate(c.case?.nextAppt),
      ...(c.timeline||[]).map(t=>safeDate(t.at||t.date)),
      ...(c.notes||[]).map(n=>safeDate(n.at||n.date))].filter(Boolean);
    const last=dates.length?new Date(Math.max(...dates.map(d=>d.getTime()))):null;
    const days=last?Math.floor((now-last)/86400000):null;
    return{c,last,days};
  }).filter(x=>(x.c.case?.status||"")!=="Closed"&&typeof x.days==="number"&&x.days>=7)
    .sort((a,b)=>b.days-a.days).slice(0,10);
};
const getPrescription = () => {
  const now=new Date();
  return state.clients.filter(c=>(c.case?.name||"").toUpperCase()==="RAF").map(c=>{
    const acc=safeDate(c.case?.accidentDate); if(!acc) return null;
    const exp=new Date(acc); exp.setFullYear(exp.getFullYear()+3);
    const days=Math.ceil((exp-now)/86400000);
    let level=days<=0?"expired":days<=30?"critical":days<=90?"warning":null;
    if(!level) return null;
    return{c,acc,exp,days,level};
  }).filter(Boolean).sort((a,b)=>a.days-b.days).slice(0,10);
};
const getActivity = () => {
  const items=[], seen=new Set();
  // Only scan 200 most recent clients for performance
  const recent=[...state.clients].sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)).slice(0,200);
  recent.forEach(c=>{
    // Timeline entries — skip generic system noise
    (c.timeline||[]).forEach(t=>{
      const ms=pastMs(t.at||t.date); if(!ms) return;
      const msg=(t.message||t.desc||"").toLowerCase();
      if(msg==="case details updated"||msg==="case updated"||msg==="") return;
      const key=`${c.id}|${Math.floor(ms/60000)}|${msg.slice(0,20)}`;
      if(seen.has(key)) return; seen.add(key);
      items.push({c,at:safeDate(t.at),ms,title:t.type||"Update",detail:t.message||t.desc||""});
    });
    // Notes — one per unique text per client
    (c.notes||[]).forEach(n=>{
      const ms=pastMs(n.at||n.date),text=(n.t||n.text||"").trim();
      if(!ms||!text) return;
      const key=`${c.id}|note|${text.slice(0,30)}`;
      if(seen.has(key)) return; seen.add(key);
      items.push({c,at:safeDate(n.at),ms,title:"Note",detail:text});
    });
    // Case created — once per client only
    const createdKey=`${c.id}|created`;
    if(!seen.has(createdKey)){
      seen.add(createdKey);
      const cms=pastMs(c.createdAt);
      if(cms) items.push({c,at:safeDate(c.createdAt),ms:cms,title:"Case Created",detail:c.case?.name||"New case"});
    }
  });
  return items.sort((a,b)=>b.ms-a.ms).slice(0,20);
};
const totalSettled = () => state.settlements.filter(s=>s.status==="Paid").reduce((s,x)=>s+Number(x.amount||0),0);

/* ════════════════════════════════════
   EMPLOYEES
════════════════════════════════════ */
const getEmployees = async () => {
  if(state.employeesCache) return state.employeesCache;
  if(!db) return [];
  try {
    let snap=await db.collection("employees").where("active","==",true).get();
    if(snap.empty) snap=await db.collection("employees").get();
    const list=[]; snap.forEach(d=>list.push({id:d.id,...d.data()}));
    list.sort((a,b)=>(a.name||"").localeCompare(b.name||""));
    state.employeesCache=list; return list;
  } catch { return state.employeesCache||[]; }
};
const populateEmployeeSelect = async () => {
  const sel=$("assignedTo"); if(!sel) return;
  const cur=sel.value,list=await getEmployees();
  sel.innerHTML=`<option value="">-- Select Employee --</option>`+list.map(e=>`<option value="${esc(e.name)}" data-email="${esc(e.email||"")}" data-role="${esc(e.role||"")}">${esc(e.name)} — ${esc(e.role||"")}</option>`).join("");
  if(cur) sel.value=cur;
  updateAssignedMeta();
};
const updateAssignedMeta = () => {
  const opt=$("assignedTo")?.selectedOptions?.[0];
  const em=$("assignedtoEmail"); if(em) em.textContent=opt?.dataset?.email?`Email: ${opt.dataset.email}`:"";
  const ro=$("assignedtoRole"); if(ro) ro.value=opt?.dataset?.role||"";
};

/* ════════════════════════════════════
   FORM VALIDATION
════════════════════════════════════ */
const setErr = (id,msg) => {
  const inp=$(id),box=document.querySelector(`[data-err="${id}"]`);
  if(!inp||!box) return;
  if(msg){inp.classList.add("invalid");box.textContent=msg;}
  else{inp.classList.remove("invalid");box.textContent="";}
};
const validateForm = (forceShow=false) => {
  let ok=true;
  const required=[
    ["clientName","Full name is required"],
    ["contact","Contact number is required"],
    ["caseType","Select a case type"],
    ["branch","Select a branch"],
    ["refNo","Ref number is required"],
    ["rafRefNo","RAF Ref No is required"],
    ["assignedTo","Assign this file to an employee"],
    ["status","Select a case status"],
    ["fileOpenedDate","Date file opened is required"],
  ];
  required.forEach(([id,msg])=>{
    const v=$(id)?.value?.trim();
    if(!v){ ok=false; if(forceShow) setErr(id,msg); }
    else setErr(id,"");
  });
  const id2=$("idNumber")?.value||"";
  if(id2&&!/^\d{13}$/.test(id2)){ok=false;if(forceShow)setErr("idNumber","ID must be exactly 13 digits");}
  else setErr("idNumber","");
  $("saveOnly")?.toggleAttribute("disabled",!ok);
  $("saveShare")?.toggleAttribute("disabled",!ok);
  return ok;
};

/* ════════════════════════════════════
   MODAL HELPERS
════════════════════════════════════ */
const openModal  = id => { const m=$(id); if(!m) return; m.classList.add("open"); document.body.style.overflow="hidden"; };
const closeModal = id => { const m=$(id); if(!m) return; m.classList.remove("open"); document.body.style.overflow=""; };

/* ════════════════════════════════════
   DRAFT AUTO-SAVE
════════════════════════════════════ */
let draftTimer;
const saveDraft = () => {
  if(state.editingId) return;
  const d=collectForm(); if(d?.name) { localStorage.setItem("msamo_draft_v5",JSON.stringify(d)); const el=$("autoSaveIndicator"); if(el){el.style.opacity="1";setTimeout(()=>el.style.opacity="0",2000);} }
};
const restoreDraft = () => {
  const raw=localStorage.getItem("msamo_draft_v5"); if(!raw||state.editingId) return;
  try{ const p=JSON.parse(raw); if(p?.name&&confirm("📋 Restore unsaved draft?")) fillForm(p); else localStorage.removeItem("msamo_draft_v5"); }
  catch{ localStorage.removeItem("msamo_draft_v5"); }
};
const clearDraft = () => { localStorage.removeItem("msamo_draft_v5"); clearInterval(draftTimer); };

/* ════════════════════════════════════
   FORM FILL / COLLECT
════════════════════════════════════ */
const setV = (id,v) => { const el=$(id); if(el) el.value=v??""; };
const fillForm = c => {
  if(!c) return;
  setV("clientName",c.name); setV("contact",c.contact); setV("idNumber",c.idNumber); setV("passportNo",c.passportNo);
  setV("age",c.age); setV("gender",c.gender); setV("maritalStatus",c.maritalStatus); setV("spouse",c.spouse);
  setV("relationship",c.relationship); setV("address",c.address); setV("branch",c.branch);
  setV("assignedTo",c.case?.lawyer); setV("linkNo",c.case?.linkNo); setV("rafRefNo",c.case?.rafRefNo);
  setV("natureOfClaimant",c.case?.natureOfClaimant); setV("accidentDate",c.case?.accidentDate);
  setV("fileOpenedDate",c.case?.fileOpenedDate); setV("vehicleReg",c.case?.vehicleReg);
  setV("caseType",c.case?.name); setV("refNo",c.case?.no); setV("status",c.case?.status);
  setV("docVisit",c.case?.doctorVisit); setV("nextDate",c.case?.nextAppt);
  const ne=$("notes"); if(ne) ne.value=(c.notes||[]).map(n=>n.t||n.text).filter(Boolean).join("\n");
};
const collectForm = () => {
  const form=$("addForm"); if(!form) return null;
  const fd=new FormData(form),get=n=>(fd.get(n)??"").toString().trim();
  const notes=get("notes").split("\n").map(t=>t.trim()).filter(Boolean)
    .map(t=>({t,by:localStorage.getItem("userName")||"Attorney",at:new Date().toISOString()}));
  return{
    id:state.editingId||null,firmId:FIRM_ID,
    name:get("clientName"),contact:get("contact"),idNumber:get("idNumber"),passportNo:get("passportNo"),
    age:get("age"),gender:get("gender"),maritalStatus:get("maritalStatus"),spouse:get("spouse"),
    relationship:get("relationship"),address:get("address"),branch:get("branch"),
    case:{no:get("refNo"),linkNo:get("linkNo"),rafRefNo:get("rafRefNo"),
      natureOfClaimant:get("natureOfClaimant"),accidentDate:get("accidentDate"),
      fileOpenedDate:get("fileOpenedDate"),vehicleReg:get("vehicleReg"),name:get("caseType"),
      status:get("status"),doctorVisit:get("docVisit"),nextAppt:get("nextDate"),lawyer:get("assignedTo")},
    notes,docs:[],timeline:[],
  };
};

/* ════════════════════════════════════
   OPEN ADD MODAL
════════════════════════════════════ */
const openAddModal = async () => {
  state.editingId=null;
  const h2=$("addModal")?.querySelector("h2"); if(h2) h2.textContent="New Matter";
  $("addForm")?.reset();
  openModal("addModal");
  await populateEmployeeSelect();
  validateForm(); restoreDraft();
  clearInterval(draftTimer); draftTimer=setInterval(saveDraft,10000);
};
const closeAddModal = () => { closeModal("addModal"); clearInterval(draftTimer); };

/* ════════════════════════════════════
   FIRESTORE
════════════════════════════════════ */
const loadFirestore = async () => {
  if(!db) return;
  renderSkeletons($("dashUpcomingList"),3); renderSkeletons($("dashNotesList"),3);
  try {
    const snap=await db.collection("clients").where("firmId","==",FIRM_ID).limit(2000).get();
    const list=[]; snap.forEach(doc=>{const d=doc.data();d.id=doc.id;list.push(d);});
    state.clients=dedup(list); saveLocal(); pushHistory(); renderAll();
  } catch(e) { console.error("Firestore load error:",e); showToast("Error loading data","error"); }
};
const saveFirestore = async c => {
  if(!db) { alert("Database not connected."); return; }
  try {
    const docId=String(c.case?.no||Date.now()).replace(/[\/\s]+/g,"_").trim();
    c.id=docId; c.updatedAt=new Date().toISOString(); if(!c.createdAt) c.createdAt=new Date().toISOString();
    await db.collection("clients").doc(docId).set(c);
  } catch(e) { console.error("Firestore write error:",e); showToast("Save failed","error"); throw e; }
};
const dedup = list => {
  const map=new Map();
  list.forEach(c=>{
    const key=String(c.case?.no||"").trim().toUpperCase().replace(/\s+/g,"");
    if(!key) return;
    if(!map.has(key)){map.set(key,c);return;}
    const ex=map.get(key); ex.timeline=[...(ex.timeline||[]),...(c.timeline||[])]; map.set(key,ex);
  });
  return [...map.values()];
};

/* ════════════════════════════════════
   SAVE CLIENT
════════════════════════════════════ */
const saveClient = async ({share}) => {
  if(!validateForm(true)) return;
  const payload=collectForm();
  if(!payload?.name||!payload?.case?.no?.trim()){showToast("Name and Ref No required","error");return;}
  const isDup=state.clients.find(c=>c.case?.no?.trim()===payload.case?.no?.trim()&&c.id!==state.editingId);
  if(isDup){showToast("⚠️ Ref No already exists","error");return;}
  const safeId=payload.case.no.replace(/[\/\s]+/g,"_").trim();
  if(state.editingId){
    const idx=state.clients.findIndex(c=>c.id===state.editingId);
    if(idx!==-1){const ex=state.clients[idx];payload.id=state.editingId;payload.timeline=ex.timeline||[];if(ex.case?.status&&ex.case.status!==payload.case?.status)addTL(payload,"system",`Status → ${payload.case?.status}`);addTL(payload,"system","Case updated");state.clients[idx]=payload;}
  } else {
    const ei=state.clients.findIndex(c=>c.case?.no?.trim()===payload.case?.no?.trim());
    if(ei!==-1){const ex=state.clients[ei];payload.id=ex.id;payload.timeline=ex.timeline||[];addTL(payload,"system","Case updated");state.clients[ei]=payload;}
    else{payload.id=safeId||Date.now().toString();addTL(payload,"system","Case created");state.clients.push(payload);}
  }
  saveLocal();
  try{await saveFirestore(payload);showToast("✅ Matter saved","success");}catch{}
  pushHistory(); clearDraft(); state.editingId=null; closeAddModal(); $("addForm")?.reset();
  renderAll(); openDetail(payload.id);
  if(share) openWhatsApp(payload);
};

/* ════════════════════════════════════
   RENDER HELPERS
════════════════════════════════════ */
const renderSkeletons = (el,n=3) => { if(!el) return; el.innerHTML=Array(n).fill(0).map(()=>`<div class="skel-card"><div class="skeleton skel-line"></div><div class="skeleton skel-line short"></div><div class="skeleton skel-line"></div></div>`).join(""); };
const stClass = c => {const s=(c.case?.status||"Open").toLowerCase();return s==="pending"?"badge-pending":s==="closed"?"badge-closed":"badge-open";};

const makeDashItem = (c,info) => `
  <div class="dash-item${info.urgent?" urgent":""}" data-id="${esc(String(c.id))}">
    <div class="top">
      <div class="who">${esc(c.name||"Client")}</div>
      <span class="badge ${stClass(c)}">${esc(c.case?.status||"Open")}</span>
    </div>
    <div class="meta">
      ${info.when?`<span class="when">${esc(info.when)}</span>`:""}
      <span class="note-text">${esc(info.detail||"")}</span>
      <span class="extra">${esc(c.branch||"—")} · Ref: ${esc(c.case?.no||"—")}</span>
    </div>
  </div>`;

const attachListClicks = el => el?.querySelectorAll(".dash-item").forEach(el=>el.addEventListener("click",()=>showCaseDetails(el.dataset.id)));
const renderList = (el,items,emptyMsg) => {
  if(!el) return;
  if(!items.length){el.innerHTML=`<div class="empty-hint">${emptyMsg}</div>`;return;}
  el.innerHTML=items.join(""); attachListClicks(el);
};

/* ════════════════════════════════════
   RENDER: DASHBOARD
════════════════════════════════════ */
const renderDashboard = () => {
  const active =state.clients.filter(c=>(c.case?.status||"")!=="Closed").length;
  const pending=state.clients.filter(c=>(c.case?.status||"")==="Pending").length;
  const closed =state.clients.filter(c=>(c.case?.status||"")==="Closed").length;
  const upcoming=state.clients.filter(c=>{const d=safeDate(c.case?.nextAppt);return d&&d>=new Date();}).length;
  const settled=totalSettled();
  if($("kpiActive"))       $("kpiActive").textContent=active;
  if($("kpiPending"))      $("kpiPending").textContent=pending;
  if($("kpiClosed"))       $("kpiClosed").textContent=closed;
  if($("kpiUpcoming"))     $("kpiUpcoming").textContent=upcoming;
  if($("kpiSettlements"))  $("kpiSettlements").textContent=fmtR(settled);

  const uname=localStorage.getItem("userName")||"Attorney";
  if($("welcomeName"))     $("welcomeName").textContent=uname;
  if($("sidebarUserName")) $("sidebarUserName").textContent=uname;
  if($("userAvatar"))      $("userAvatar").textContent=uname.charAt(0).toUpperCase();
  if($("sidebarUserRole")) $("sidebarUserRole").textContent=localStorage.getItem("userRole")||"Attorney";
  if($("todayDate"))       $("todayDate").textContent=new Date().toLocaleDateString("en-ZA",{weekday:"long",year:"numeric",month:"long",day:"numeric"});

  /* upcoming appointments */
  const upData=getUpcoming();
  if($("dashUpcomingCount")) $("dashUpcomingCount").textContent=upData.length;
  renderList($("dashUpcomingList"),upData.map(x=>makeDashItem(x.c,{urgent:daysFromNow(x.w)<=3&&daysFromNow(x.w)>=0,when:`${apptLabel(x.w)} · ${fmtDate(x.w)}`,detail:x.c.case?.name||"Appointment"})),"No upcoming appointments");

  /* recent notes */
  const nData=getRecentNotes();
  if($("dashNotesCount")) $("dashNotesCount").textContent=nData.length;
  renderList($("dashNotesList"),nData.map(n=>makeDashItem(n.c,{urgent:false,when:fmtDate(n.at),detail:n.text})),"No notes yet");

  /* activity */
  const aData=getActivity();
  if($("dashActivityCount")) $("dashActivityCount").textContent=aData.length;
  renderList($("dashActivityList"),aData.map(a=>makeDashItem(a.c,{urgent:false,when:fmtDate(a.at),detail:`${a.title}: ${a.detail}`})),"No recent activity");

  /* stale */
  const sData=getStale();
  if($("dashStaleCount")) $("dashStaleCount").textContent=sData.length;
  renderList($("dashStaleList"),sData.map(x=>makeDashItem(x.c,{urgent:x.days>30,when:x.last?fmtDate(x.last):"No activity",detail:`Inactive ${x.days} days — follow up required`})),"No stale matters 🎉");

  /* prescription */
  const rxData=getPrescription();
  if($("dashPrescriptionCount")) $("dashPrescriptionCount").textContent=rxData.length;
  renderList($("dashPrescriptionList"),rxData.map(x=>makeDashItem(x.c,{urgent:x.level==="expired"||x.level==="critical",when:fmtDate(x.acc),detail:x.level==="expired"?"RAF PRESCRIPTION EXPIRED":`${x.days} days until prescription`})),"No prescription alerts");

  /* branch strip */
  renderBranchStrip();
};

const renderBranchStrip = () => {
  const grid=$("branchGrid"); if(!grid) return;
  const map={};
  state.clients.forEach(c=>{const b=c.branch||"Unassigned",s=c.case?.status||"Open";if(!map[b])map[b]={Open:0,Pending:0,Closed:0,Total:0};map[b].Total++;map[b][s]=(map[b][s]||0)+1;});
  if(!Object.keys(map).length){grid.innerHTML=`<div class="empty-state"><div class="empty-icon">🏢</div><div class="empty-msg">No branch data yet</div></div>`;return;}
  grid.innerHTML=Object.keys(map).sort().map(b=>`<div class="branch-card"><div class="b-name">${esc(b)}</div><div class="b-meta"><span class="branch-pill">Open: ${map[b].Open}</span><span class="branch-pill">Pending: ${map[b].Pending}</span><span class="branch-pill">Closed: ${map[b].Closed}</span><span class="branch-pill">Total: ${map[b].Total}</span></div></div>`).join("");
};

/* ════════════════════════════════════
   RENDER: CLIENT CARDS (shared)
════════════════════════════════════ */
const renderCards = (gridId,statusFilter,search="") => {
  const box=$(gridId); if(!box) return;
  const filtered=state.clients.filter(c=>
    (statusFilter==="All"||(c.case?.status||"")===statusFilter)&&
    (!search||[c.name,c.contact,c.branch,c.case?.name,c.case?.status,c.case?.no,c.case?.rafRefNo].filter(Boolean).join(" ").toLowerCase().includes(search))
  );
  if(!filtered.length){box.innerHTML=`<div class="empty-state"><div class="empty-icon">🔍</div><div class="empty-msg">No matters match</div><div class="empty-sub">Try adjusting filters</div></div>`;return;}
  box.innerHTML="";
  filtered.forEach(c=>{
    const card=document.createElement("div"); card.className="client-card"; card.dataset.id=c.id;
    const st=(c.case?.status||"Open").toLowerCase();
    card.innerHTML=`<div class="quick-actions"><button class="btn-icon" data-action="edit" title="Edit">✏️</button><button class="btn-icon" data-action="wa" title="WhatsApp">📱</button><button class="btn-icon" data-action="view" title="Open Docket">📋</button></div>
      <div class="cc-top"><div class="cc-name">${esc(c.name||"")}</div><span class="cc-status ${st}">${esc(c.case?.status||"Open")}</span></div>
      <div class="cc-meta"><span class="cc-case">${esc(c.case?.name||"—")}</span>${c.case?.no?`<span class="cc-ref">Ref: ${esc(c.case.no)}</span>`:""}</div>
      <div class="cc-branch">${esc(c.branch||"—")}</div>
      <div class="cc-docket-link">📋 Open Case Docket →</div>`;
    card.querySelector('[data-action="edit"]')?.addEventListener("click",e=>{e.stopPropagation();enterEditMode(c.id);});
    card.querySelector('[data-action="wa"]')?.addEventListener("click",e=>{e.stopPropagation();openWhatsApp(c);});
    card.querySelector('[data-action="view"]')?.addEventListener("click",e=>{e.stopPropagation();showCaseDetails(c.id);});
    card.addEventListener("click",()=>showCaseDetails(c.id));
    box.appendChild(card);
  });
};

const renderAll = () => {
  renderDashboard();
  renderCards("clientCards",state.clientFilter,state.searchTerm);
  renderCards("mattersClientCards",state.mattersFilter,state.searchTerm);
};

/* ════════════════════════════════════
   DETAIL PANEL
════════════════════════════════════ */
const openDetail = id => {
  const c=state.clients.find(x=>String(x.id)===String(id)); if(!c) return;
  state.currentDetailId=c.id;
  if($("detailTitle")) $("detailTitle").textContent=`${safe(c.name)} — ${safe(c.case?.name)}`;
  if($("cName"))       $("cName").textContent=safe(c.name);
  if($("cContact"))    $("cContact").textContent=safe(c.contact);
  if($("cPassportNo")) $("cPassportNo").textContent=safe(c.passportNo);
  if($("caseName"))    $("caseName").textContent=safe(c.case?.name);
  const sel=$("caseStatus");
  if(sel){const s=c.case?.status||"Open";sel.textContent=s;sel.className=`dp-v status-badge status-${s.toLowerCase()}`;}
  $("detailPanel")?.classList.add("open");
};
const closeDetail = () => $("detailPanel")?.classList.remove("open");

const enterEditMode = async (id=null) => {
  const cid=id||state.currentDetailId; if(!cid) return;
  const c=state.clients.find(x=>x.id===cid); if(!c) return;
  state.editingId=cid;
  await populateEmployeeSelect();
  fillForm(c);
  const h2=$("addModal")?.querySelector("h2"); if(h2) h2.textContent="Edit Matter";
  openModal("addModal"); validateForm();
};

/* ════════════════════════════════════
   WHATSAPP
════════════════════════════════════ */
const openWhatsApp = c => {
  const text=`📂 *MSAMO ATTORNEYS – CASE SUMMARY*\n\n👤 Client: ${c.name}\n📑 Case Type: ${c.case?.name||"-"}\n🔖 Ref No: ${c.case?.no||"-"}\n📌 Status: ${c.case?.status||"-"}\n⏰ Next Appointment: ${c.case?.nextAppt||"-"}\n\n— Msamo Attorneys`;
  const phone=String(c.contact||"").replace(/\D/g,"");
  if(!phone){showToast("No contact number","error");return;}
  window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`,"_blank");
};

/* ════════════════════════════════════
   VIEW SWITCHING
════════════════════════════════════ */
const allViews=["dashboardView","mattersView","branchesView","settlementsView","reportsView","automationView","aiView","caseDetailsView"];
const showView = which => {
  allViews.forEach(id=>{const el=$(id);if(el) el.classList.toggle("hidden",id!==which);});
  document.querySelectorAll(".nav-btn").forEach(b=>b.classList.remove("active"));
  state.currentView=which;
};

/* ════════════════════════════════════
   CASE DETAILS
════════════════════════════════════ */
const showCaseDetails = id => {
  window.location.href = `case-docket.html?id=${encodeURIComponent(id)}`;
};
const fillCaseHeader = c => {
  if($("caseHeading")) $("caseHeading").textContent=`${safe(c.name)} — ${safe(c.case?.no)}`;
  if($("cdSub"))       $("cdSub").textContent=`${safe(c.case?.name)} · ${safe(c.branch)}`;
  if($("cdAssigned"))  $("cdAssigned").textContent=safe(c.case?.lawyer);
  if($("cdStatus"))    $("cdStatus").textContent=`Status: ${safe(c.case?.status)}`;
  const latestOf=type=>{const e=ensureTL(c).filter(t=>t.type===type&&t.date);return e.length?e.sort((a,b)=>new Date(b.date)-new Date(a.date))[0].date:"";};
  if($("cdSummons")) $("cdSummons").textContent=safe(c.case?.summonsDate||latestOf("Summons"));
  if($("cdDoctor"))  $("cdDoctor").textContent=safe(c.case?.doctorVisit||latestOf("Doctor Visit"));
  if($("cdAppt"))    $("cdAppt").textContent=safe(c.case?.nextAppt||latestOf("Appointment"));
};
const fillCaseReport = c => {
  const set=(id,v)=>{const el=$(id);if(el)el.textContent=safe(v);};
  set("rClientName",c.name);set("rContact",c.contact);set("rIdNumber",c.idNumber);set("rPassport",c.passportNo);
  set("rGender",c.gender);set("rAge",c.age);set("rMarital",c.maritalStatus);set("rSpouse",c.spouse);
  set("rRelationship",c.relationship);set("rAddress",c.address);set("rBranch",c.branch);
  set("rCaseType",c.case?.name);set("rRefNo",c.case?.no);set("rRafRefNo",c.case?.rafRefNo);
  set("rLinkNo",c.case?.linkNo);set("rNature",c.case?.natureOfClaimant);set("rVehicleReg",c.case?.vehicleReg);
  set("rFileOpened",c.case?.fileOpenedDate);set("rAccidentDate",c.case?.accidentDate);
  set("rCaseStatus",c.case?.status);set("rAssignedTo",c.case?.lawyer);
  const ne=$("rNotes");if(ne) ne.textContent=Array.isArray(c.notes)&&c.notes.length?c.notes.map(n=>n.t||n.text).filter(Boolean).join("\n"):"No notes available.";
};
const renderTimeline = c => {
  const wrap=$("cdTimeline"); if(!wrap) return;
  const tl=ensureTL(c);
  if(!tl.length){wrap.innerHTML=`<div class="empty-state"><div class="empty-icon">📋</div><div class="empty-msg">No timeline yet</div><div class="empty-sub">Click "+ Timeline Entry" to start</div></div>`;return;}
  const sorted=[...tl].sort((a,b)=>new Date(b.date||b.at||0)-new Date(a.date||a.at||0));
  wrap.innerHTML=sorted.map((t,i)=>`<div class="timeline-item${t.urgent==="Yes"?" urgent":""}"><div class="tl-top"><div class="tl-left"><span class="tl-type">${esc(t.type||"Note")}</span>${t.urgent==="Yes"?`<span class="tl-urgent">URGENT</span>`:""}</div><span class="tl-date">${esc(t.date||fmtDate(safeDate(t.at))||"")}</span></div><div class="tl-desc">${esc(t.desc||t.message||"")}</div><div class="tl-foot"><span style="font-size:11px;color:var(--muted)">${t.person?"👤 "+esc(t.person):""}</span><button class="tl-del" data-idx="${i}">Delete</button></div></div>`).join("");
  wrap.querySelectorAll(".tl-del").forEach(btn=>btn.addEventListener("click",async()=>{
    const target=sorted[Number(btn.dataset.idx)];
    c.timeline=(c.timeline||[]).filter(x=>x!==target);
    saveLocal();await saveFirestore(c);pushHistory();renderTimeline(c);fillCaseHeader(c);showToast("Entry deleted");
  }));
};
const saveTimelineEntry = async e => {
  e.preventDefault();
  const c=state.clients.find(x=>x.id===state.currentDetailId); if(!c){showToast("Open a client first","error");return;}
  const type=$("cdType")?.value?.trim(),date=$("cdDate")?.value?.trim(),desc=$("cdDesc")?.value?.trim();
  const person=$("cdPerson")?.value?.trim(),urgent=$("cdUrgent")?.value||"No";
  if(!type||!date||!desc){showToast("Fill Type, Date and Description","error");return;}
  ensureTL(c).push({type,date,desc,person,urgent});
  if(type==="Doctor Visit") c.case.doctorVisit=date;
  if(type==="Appointment")  c.case.nextAppt=date;
  if(type==="Summons")      c.case.summonsDate=date;
  saveLocal();await saveFirestore(c);pushHistory();
  closeModal("cdTimelineModal");fillCaseHeader(c);renderTimeline(c);showToast("Timeline entry added");
};

/* ════════════════════════════════════
   BRANCHES VIEW
════════════════════════════════════ */
const renderBranches = () => {
  const map={};
  state.clients.forEach(c=>{const b=c.branch||"Unknown",s=c.case?.status||"Open";if(!map[b])map[b]={clients:0,open:0,pending:0,closed:0,appts:0};map[b].clients++;if(s==="Open")map[b].open++;if(s==="Pending")map[b].pending++;if(s==="Closed")map[b].closed++;if(c.case?.nextAppt)map[b].appts++;});
  const names=Object.keys(map).sort();
  if($("kpiBranches")) $("kpiBranches").textContent=names.length;
  if($("kpiBranchClients")) $("kpiBranchClients").textContent=state.clients.length;
  if($("kpiBranchPending")) $("kpiBranchPending").textContent=state.clients.filter(c=>c.case?.status==="Pending").length;
  if($("kpiBranchAppts")) $("kpiBranchAppts").textContent=state.clients.filter(c=>!!c.case?.nextAppt).length;
  const grid=$("branchesGrid"); if(!grid) return;
  if(!names.length){grid.innerHTML=`<div class="empty-state"><div class="empty-icon">🏢</div><div class="empty-msg">No branch data yet</div></div>`;return;}
  const maxC=Math.max(...names.map(b=>map[b].clients),1);
  grid.innerHTML=names.map(b=>{const d=map[b];const p=v=>d.clients?Math.round(v/d.clients*100):0;const lp=Math.max(14,Math.round(d.clients/maxC*100));
    return`<div class="branch-chart-card"><h3>${esc(b)}</h3><div class="branch-total">${d.clients} clients</div><div class="branch-bars">
      <div class="branch-bar-row"><span class="branch-bar-label">Open</span><div class="branch-bar-track"><div class="branch-bar-fill open" style="width:${p(d.open)}%"></div></div><span class="branch-bar-value">${d.open}</span></div>
      <div class="branch-bar-row"><span class="branch-bar-label">Pending</span><div class="branch-bar-track"><div class="branch-bar-fill pending" style="width:${p(d.pending)}%"></div></div><span class="branch-bar-value">${d.pending}</span></div>
      <div class="branch-bar-row"><span class="branch-bar-label">Closed</span><div class="branch-bar-track"><div class="branch-bar-fill closed" style="width:${p(d.closed)}%"></div></div><span class="branch-bar-value">${d.closed}</span></div>
      <div class="branch-bar-row"><span class="branch-bar-label">Appts</span><div class="branch-bar-track"><div class="branch-bar-fill appt" style="width:${p(d.appts)}%"></div></div><span class="branch-bar-value">${d.appts}</span></div>
    </div><div class="branch-mini-meter"><div class="branch-mini-label">Branch load</div><div class="branch-mini-track"><div class="branch-mini-fill" style="width:${lp}%"></div></div></div></div>`;
  }).join("");
};

/* ════════════════════════════════════
   SETTLEMENTS
════════════════════════════════════ */
const populateSettlementClientSelect = () => {
  const sel=$("stlClient"); if(!sel) return;
  sel.innerHTML=`<option value="">Select matter…</option>`+
    state.clients.map(c=>`<option value="${esc(c.id)}">${esc(c.name)} — ${esc(c.case?.no||"")}</option>`).join("");
};
const renderSettlements = () => {
  const stls=state.settlements;
  const total=stls.reduce((s,x)=>s+Number(x.amount||0),0);
  const paid=stls.filter(s=>s.status==="Paid").reduce((s,x)=>s+Number(x.amount||0),0);
  const pending=stls.filter(s=>s.status!=="Paid").length;
  const paidCount=stls.filter(s=>s.status==="Paid").length;
  if($("stlTotal")) $("stlTotal").textContent=fmtR(total);
  if($("stlCount")) $("stlCount").textContent=stls.length;
  if($("stlPending")) $("stlPending").textContent=pending;
  if($("stlPaid")) $("stlPaid").textContent=paidCount;
  if($("stlListCount")) $("stlListCount").textContent=stls.length;
  const tbody=$("settlementsBody"); if(!tbody) return;
  if(!stls.length){tbody.innerHTML=`<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--muted);font-weight:600">No settlements recorded yet</td></tr>`;return;}
  tbody.innerHTML=stls.slice().reverse().map((s,i)=>{
    const c=state.clients.find(x=>x.id===s.clientId);
    const sc=s.status==="Paid"?"badge-paid":s.status==="Disputed"?"badge-disputed":s.status==="Pending Payout"?"badge-pending":"badge-open";
    return`<tr>
      <td><strong>${esc(s.clientName||c?.name||"—")}</strong></td>
      <td>${esc(s.refNo||c?.case?.no||"—")}</td>
      <td>${esc(s.type||"RAF")}</td>
      <td class="amount-cell">${fmtR(s.amount)}</td>
      <td>${esc(fmtDateShort(safeDate(s.date)))}</td>
      <td><span class="badge ${sc}">${esc(s.status)}</span></td>
      <td><button class="btn btn-ghost" style="padding:4px 10px;font-size:12px" data-si="${stls.length-1-i}">🗑</button></td>
    </tr>`;
  }).join("");
  tbody.querySelectorAll("[data-si]").forEach(btn=>btn.addEventListener("click",()=>{
    const ri=Number(btn.dataset.si);
    if(confirm("Delete this settlement record?")){ state.settlements.splice(ri,1); saveLocal(); renderSettlements(); showToast("Settlement deleted"); }
  }));
};
const saveSettlement = e => {
  e.preventDefault();
  const cid=$("stlClient")?.value; if(!cid){showToast("Select a matter","error");return;}
  const c=state.clients.find(x=>x.id===cid);
  const amount=Number($("stlAmount")?.value||0);
  if(!amount||amount<=0){showToast("Enter a valid amount","error");return;}
  const stl={
    id:Date.now().toString(),clientId:cid,clientName:c?.name||"",refNo:c?.case?.no||"",
    amount,date:$("stlDate")?.value||"",status:$("stlStatus")?.value||"Pending Payout",
    type:$("stlType")?.value||"RAF",attorney:Number($("stlAttorney")?.value||0),
    notes:$("stlNotes")?.value||"",createdAt:new Date().toISOString()
  };
  state.settlements.push(stl);
  addAutoLog(`Settlement recorded for ${c?.name||""} — ${fmtR(amount)}`);
  saveLocal(); renderSettlements(); closeModal("settlementModal"); $("settlementForm")?.reset();
  showToast("✅ Settlement recorded","success");
};

/* ════════════════════════════════════
   REPORTS
════════════════════════════════════ */
const renderBarChart = (containerId,data,colorFn) => {
  const el=$(containerId); if(!el) return;
  const max=Math.max(...data.map(d=>d.v),1);
  el.innerHTML=`<div class="chart-bar-group">${data.map(d=>`
    <div class="chart-bar-row">
      <span class="chart-bar-key" title="${esc(d.k)}">${esc(d.k)}</span>
      <div class="chart-bar-track"><div class="chart-bar-val" style="width:${Math.round(d.v/max*100)}%;background:${colorFn(d.k)}">${d.v>0?d.v:""}</div></div>
      <span class="chart-bar-num">${d.v}</span>
    </div>`).join("")}</div>`;
};
const COLORS=["#2563EB","#C87F1E","#16A34A","#9333EA","#DC2626","#0891B2","#D97706","#0F766E"];
const colorByIdx=arr=>(k)=>COLORS[arr.indexOf(k)%COLORS.length];

const renderReports = () => {
  const clients=state.clients;
  const stls=state.settlements;
  if($("rptTotal"))    $("rptTotal").textContent=clients.length;
  if($("rptSettled"))  $("rptSettled").textContent=fmtR(totalSettled());
  if($("rptRx"))       $("rptRx").textContent=getPrescription().length;
  if($("rptStale"))    $("rptStale").textContent=getStale().length;

  /* Status chart */
  const statuses=["Open","Pending","Closed"];
  renderBarChart("rptStatusChart",statuses.map(s=>({k:s,v:clients.filter(c=>(c.case?.status||"Open")===s).length})),colorByIdx(statuses));

  /* Branch chart */
  const brMap={};clients.forEach(c=>{const b=c.branch||"Unknown";brMap[b]=(brMap[b]||0)+1;});
  const brKeys=Object.keys(brMap).sort();
  renderBarChart("rptBranchChart",brKeys.map(k=>({k,v:brMap[k]})),colorByIdx(brKeys));

  /* Case type chart */
  const ctMap={};clients.forEach(c=>{const t=c.case?.name||"Unknown";ctMap[t]=(ctMap[t]||0)+1;});
  const ctKeys=Object.keys(ctMap).sort();
  renderBarChart("rptCaseTypeChart",ctKeys.map(k=>({k,v:ctMap[k]})),colorByIdx(ctKeys));

  /* Attorney chart */
  const atMap={};clients.forEach(c=>{const a=c.case?.lawyer||"Unassigned";atMap[a]=(atMap[a]||0)+1;});
  const atKeys=Object.keys(atMap).sort();
  renderBarChart("rptAttorneyChart",atKeys.map(k=>({k,v:atMap[k]})),colorByIdx(atKeys));

  /* Prescription risk register */
  const rxBody=$("rxTableBody"); if(!rxBody) return;
  const rx=getPrescription();
  if(!rx.length){rxBody.innerHTML=`<tr><td colspan="6" style="text-align:center;padding:32px;color:var(--muted);font-weight:600">No RAF prescription alerts</td></tr>`;return;}
  rxBody.innerHTML=rx.map(x=>{
    const lc=x.level==="expired"||x.level==="critical"?"badge-pending":"badge-open";
    return`<tr>
      <td><strong>${esc(x.c.name)}</strong></td>
      <td>${esc(x.c.case?.no||"—")}</td>
      <td>${esc(fmtDateShort(x.acc))}</td>
      <td>${esc(fmtDateShort(x.exp))}</td>
      <td><span class="badge ${lc}">${x.days<=0?"EXPIRED":x.days+" days"}</span></td>
      <td><span class="badge ${lc}">${x.level.toUpperCase()}</span></td>
    </tr>`;
  }).join("");
};

const exportCSV = () => {
  const rows=[["Name","Branch","Case Type","Ref No","Status","Attorney","File Opened","Accident Date","Next Appt"]];
  state.clients.forEach(c=>rows.push([c.name||"",c.branch||"",c.case?.name||"",c.case?.no||"",c.case?.status||"",c.case?.lawyer||"",c.case?.fileOpenedDate||"",c.case?.accidentDate||"",c.case?.nextAppt||""]));
  const csv=rows.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
  const a=document.createElement("a");a.href="data:text/csv;charset=utf-8,"+encodeURIComponent(csv);a.download="msamo_matters.csv";a.click();
  showToast("CSV exported");
};

/* ════════════════════════════════════
   AUTOMATION
════════════════════════════════════ */
const addAutoLog = msg => {
  state.autoLog.unshift({msg,at:new Date().toISOString()});
  state.autoLog=state.autoLog.slice(0,50);
  saveLocal();
};
const AUTOMATION_RULES=[
  {id:"prescription",icon:"🚨",title:"Prescription Alerts",desc:"Automatically flags RAF matters where the 3-year prescription period is within 90 days or expired.",badge:"Daily"},
  {id:"stale",icon:"⚠️",title:"Stale Matter Alerts",desc:"Highlights matters with no activity for 7+ days so no case gets forgotten.",badge:"Daily"},
  {id:"appointments",icon:"📅",title:"Appointment Reminders",desc:"Sends WhatsApp reminder to clients 48 hours before their scheduled appointment.",badge:"On schedule"},
  {id:"whatsapp",icon:"💬",title:"Auto WhatsApp on New Matter",desc:"Sends a welcome WhatsApp message to the client when a new matter is created.",badge:"On create"},
  {id:"settlements",icon:"💰",title:"Settlement Notifications",desc:"Notifies the assigned attorney by WhatsApp when a settlement is marked as Paid.",badge:"On update"},
];
const renderAutomation = () => {
  const grid=$("automationGrid"); if(!grid) return;
  grid.innerHTML=AUTOMATION_RULES.map(r=>`
    <div class="auto-card">
      <div class="auto-card-head">
        <span class="auto-icon">${r.icon}</span>
        <div><h3>${r.title}</h3><span class="badge badge-open" style="font-size:10px">${r.badge}</span></div>
      </div>
      <p>${r.desc}</p>
      <div class="auto-card-foot">
        <label class="auto-toggle">
          <input type="checkbox" ${state.automationToggles[r.id]?"checked":""} data-rule="${r.id}" />
          <span class="auto-slider"></span>
        </label>
        <span class="auto-last-run" id="autoLast_${r.id}">Checking…</span>
      </div>
    </div>`).join("");
  grid.querySelectorAll("[data-rule]").forEach(cb=>{
    cb.addEventListener("change",()=>{
      state.automationToggles[cb.dataset.rule]=cb.checked;
      const msg=`Automation "${cb.dataset.rule}" ${cb.checked?"enabled":"disabled"}`;
      addAutoLog(msg); showToast(msg); renderAutoLog();
    });
  });
  AUTOMATION_RULES.forEach(r=>{
    const el=$(`autoLast_${r.id}`);
    if(el) el.textContent=state.automationToggles[r.id]?"✅ Active":"⏸ Paused";
  });
  renderAutoLog();
  /* run prescription check */
  if(state.automationToggles.prescription){
    const rx=getPrescription();
    if(rx.length) addAutoLog(`Prescription check: ${rx.length} RAF matter(s) require attention`);
  }
  if(state.automationToggles.stale){
    const st=getStale();
    if(st.length) addAutoLog(`Stale check: ${st.length} matter(s) with no activity in 7+ days`);
  }
  renderAutoLog();
};
const renderAutoLog = () => {
  const el=$("autoLogList"); if(!el) return;
  if($("autoLogCount")) $("autoLogCount").textContent=state.autoLog.length;
  if(!state.autoLog.length){el.innerHTML=`<div class="empty-hint">No automation events yet</div>`;return;}
  el.innerHTML=state.autoLog.map(l=>`<div class="dash-item" style="cursor:default">
    <div class="top"><div class="who">⚡ ${esc(l.msg)}</div><span class="badge badge-open">Auto</span></div>
    <div class="meta"><span class="when">${esc(fmtDate(safeDate(l.at)))}</span></div>
  </div>`).join("");
};

/* ════════════════════════════════════
   AI ASSISTANT
════════════════════════════════════ */
const buildPracticeContext = () => {
  const clients=state.clients;
  const stls=state.settlements;
  const upcoming=getUpcoming().map(x=>`${x.c.name} (${fmtDate(x.w)})`).join(", ")||"None";
  const stale=getStale().map(x=>`${x.c.name} (${x.days} days inactive)`).join(", ")||"None";
  const rx=getPrescription().map(x=>`${x.c.name} — ${x.days} days left (${x.level})`).join(", ")||"None";
  const byBranch={};clients.forEach(c=>{const b=c.branch||"Unknown";byBranch[b]=(byBranch[b]||0)+1;});
  const branchSummary=Object.entries(byBranch).map(([b,n])=>`${b}: ${n}`).join(", ");
  const byAtty={};clients.forEach(c=>{const a=c.case?.lawyer||"Unassigned";byAtty[a]=(byAtty[a]||0)+1;});
  const attySummary=Object.entries(byAtty).map(([a,n])=>`${a}: ${n}`).join(", ");
  const totalStl=stls.reduce((s,x)=>s+Number(x.amount||0),0);
  const paidStl=stls.filter(s=>s.status==="Paid").reduce((s,x)=>s+Number(x.amount||0),0);
  return `You are the AI assistant for Msamo Attorneys, a South African law firm. You have access to the following live practice data:

PRACTICE SUMMARY:
- Total matters: ${clients.length}
- Open: ${clients.filter(c=>(c.case?.status||"")!=="Closed"&&(c.case?.status||"")!=="Pending").length}
- Pending: ${clients.filter(c=>c.case?.status==="Pending").length}
- Closed: ${clients.filter(c=>c.case?.status==="Closed").length}

BRANCHES: ${branchSummary||"No data"}
ATTORNEY WORKLOAD: ${attySummary||"No data"}

UPCOMING APPOINTMENTS (next 10): ${upcoming}
STALE MATTERS (7+ days inactive): ${stale}
RAF PRESCRIPTION ALERTS: ${rx}

SETTLEMENTS:
- Total recorded: ${stls.length}
- Total value: ${fmtR(totalStl)}
- Paid out: ${fmtR(paidStl)}
- Pending payout: ${stls.filter(s=>s.status!=="Paid").length}

MATTER LIST (last 30):
${clients.slice(-30).map(c=>`- ${c.name} | Branch: ${c.branch||"?"} | Type: ${c.case?.name||"?"} | Status: ${c.case?.status||"?"} | Ref: ${c.case?.no||"?"} | Attorney: ${c.case?.lawyer||"?"} | Accident: ${c.case?.accidentDate||"N/A"} | Next Appt: ${c.case?.nextAppt||"None"}`).join("\n")}

Answer in clear, professional South African legal context. Be concise, specific, and action-oriented. If data is missing say so.`;
};

const aiConversation=[];
const appendAIMessage = (role,text) => {
  const el=$("aiMessages"); if(!el) return;
  const isUser=role==="user";
  const div=document.createElement("div");
  div.className=`ai-msg ${isUser?"ai-msg-user":"ai-msg-bot"}`;
  div.innerHTML=`<div class="ai-msg-avatar">${isUser?"👤":"🤖"}</div><div class="ai-msg-bubble">${isUser?esc(text):text}</div>`;
  el.appendChild(div); el.scrollTop=el.scrollHeight;
};
const sendAIMessage = async () => {
  const inp=$("aiInput"); if(!inp) return;
  const userMsg=inp.value.trim(); if(!userMsg) return;
  inp.value=""; appendAIMessage("user",userMsg);
  const status=$("aiStatus"); if(status) status.innerHTML=`<span class="ai-thinking"><span></span><span></span><span></span></span> AI is analysing your practice data…`;
  aiConversation.push({role:"user",content:userMsg});
  try {
    const systemCtx=buildPracticeContext();
    const resp=await fetch("https://api.anthropic.com/v1/messages",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        model:"claude-sonnet-4-6",max_tokens:1000,
        system:systemCtx,
        messages:aiConversation.slice(-10)
      })
    });
    const data=await resp.json();
    const reply=data.content?.map(b=>b.text||"").join("")||"Sorry, I could not process that request.";
    aiConversation.push({role:"assistant",content:reply});
    appendAIMessage("assistant",reply.replace(/\n/g,"<br/>").replace(/\*\*(.*?)\*\*/g,"<strong>$1</strong>").replace(/\*(.*?)\*/g,"<em>$1</em>"));
    if(status) status.innerHTML="";
  } catch(err) {
    console.error("AI error:",err);
    appendAIMessage("assistant","⚠️ AI request failed. Please check your connection and try again.");
    if(status) status.innerHTML="";
  }
};

/* ════════════════════════════════════
   KEYBOARD SHORTCUTS
════════════════════════════════════ */
const setupKeys = () => {
  document.addEventListener("keydown",e=>{
    if(e.target.matches("input,textarea,select")) return;
    if((e.ctrlKey||e.metaKey)&&e.key==="n"){e.preventDefault();openAddModal();}
    if((e.ctrlKey||e.metaKey)&&e.key==="f"){e.preventDefault();$("clientSearch")?.focus();}
    if((e.ctrlKey||e.metaKey)&&e.key==="z"){e.preventDefault();e.shiftKey?redo():undo();}
    if(e.key==="Escape"){closeDetail();closeAddModal();closeModal("cdTimelineModal");closeModal("settlementModal");}
  });
};

/* ════════════════════════════════════
   NAV HELPER
════════════════════════════════════ */
const setActiveNav = id => {
  document.querySelectorAll(".nav-btn").forEach(b=>b.classList.remove("active"));
  $(id)?.classList.add("active");
};

/* ════════════════════════════════════
   INIT
════════════════════════════════════ */
document.addEventListener("DOMContentLoaded",async()=>{
  loadLocal(); setupKeys();

  /* ── NAV ── */
  $("navDashboard")?.addEventListener("click",()=>{showView("dashboardView");setActiveNav("navDashboard");renderAll();});
  $("navMatters")?.addEventListener("click",()=>{showView("mattersView");setActiveNav("navMatters");renderCards("mattersClientCards",state.mattersFilter);});
  $("navBranches")?.addEventListener("click",()=>{showView("branchesView");setActiveNav("navBranches");renderBranches();});
  $("navSettlements")?.addEventListener("click",()=>{showView("settlementsView");setActiveNav("navSettlements");populateSettlementClientSelect();renderSettlements();});
  $("navReports")?.addEventListener("click",()=>{showView("reportsView");setActiveNav("navReports");renderReports();});
  $("navAutomation")?.addEventListener("click",()=>{showView("automationView");setActiveNav("navAutomation");renderAutomation();});
  $("navAI")?.addEventListener("click",()=>{showView("aiView");setActiveNav("navAI");});
  $("navSearch")?.addEventListener("click",()=>{showView("dashboardView");setActiveNav("navSearch");$("clientSearch")?.focus();});
  $("navAdd")?.addEventListener("click",()=>openAddModal());

  /* ── MOBILE SIDEBAR ── */
  const sbar=document.querySelector(".sidebar");
  const overlay=$("sidebarOverlay");
  $("mobToggle")?.addEventListener("click",()=>{sbar?.classList.toggle("mob-open");overlay?.classList.toggle("hidden");});
  overlay?.addEventListener("click",()=>{sbar?.classList.remove("mob-open");overlay.classList.add("hidden");});

  /* ── ADD MATTER ── */
  $("addBtn")?.addEventListener("click",e=>{e.preventDefault();openAddModal();});
  $("mattersAddBtn")?.addEventListener("click",()=>openAddModal());
  $("closeBtn")?.addEventListener("click",e=>{e.preventDefault();closeAddModal();});
  $("addModalBackdrop")?.addEventListener("click",()=>closeAddModal());
  $("addForm")?.addEventListener("input", ()=>validateForm(false));
  $("addForm")?.addEventListener("change", ()=>validateForm(false));
  $("assignedTo")?.addEventListener("change",updateAssignedMeta);
  $("refNo")?.addEventListener("input",e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9\/\- ]/g,"");});
  $("saveOnly")?.addEventListener("click",e=>{e.preventDefault();saveClient({share:false});});
  $("saveShare")?.addEventListener("click",e=>{e.preventDefault();saveClient({share:true});});

  /* ── QUICK PILLS ── */
  $("quickNewMatter")?.addEventListener("click",()=>openAddModal());
  $("quickSettlement")?.addEventListener("click",()=>{showView("settlementsView");setActiveNav("navSettlements");populateSettlementClientSelect();renderSettlements();openModal("settlementModal");});
  $("quickAI")?.addEventListener("click",()=>{showView("aiView");setActiveNav("navAI");});
  $("quickAddNote")?.addEventListener("click",()=>showToast("Open a case and add a note via the timeline"));
  $("quickAppointment")?.addEventListener("click",()=>showToast("Open a case to set the next appointment"));
  $("quickWhatsApp")?.addEventListener("click",()=>{if(!state.currentDetailId){showToast("Select a client first","error");return;}const c=state.clients.find(x=>x.id===state.currentDetailId);if(c) openWhatsApp(c);});

  /* ── DETAIL PANEL ── */
  $("closeDetailBtn")?.addEventListener("click",closeDetail);
  $("editBtn")?.addEventListener("click",()=>enterEditMode());
  $("waBtn")?.addEventListener("click",()=>{const c=state.clients.find(x=>x.id===state.currentDetailId);if(c) openWhatsApp(c);});
  $("viewBtn")?.addEventListener("click",()=>{if(state.currentDetailId) showCaseDetails(state.currentDetailId);});

  /* ── CASE DETAILS ── */
  $("cdBackBtn")?.addEventListener("click",()=>{showView("dashboardView");setActiveNav("navDashboard");});
  $("cdAddTimelineBtn")?.addEventListener("click",()=>{$("cdTimelineForm")?.reset();openModal("cdTimelineModal");});
  $("cdTimelineClose")?.addEventListener("click",()=>closeModal("cdTimelineModal"));
  $("cdCancel")?.addEventListener("click",()=>closeModal("cdTimelineModal"));
  $("tlModalBackdrop")?.addEventListener("click",()=>closeModal("cdTimelineModal"));
  $("cdTimelineForm")?.addEventListener("submit",saveTimelineEntry);

  /* ── SETTLEMENTS ── */
  $("addSettlementBtn")?.addEventListener("click",()=>{populateSettlementClientSelect();openModal("settlementModal");});
  $("stlClose")?.addEventListener("click",()=>closeModal("settlementModal"));
  $("stlCancel")?.addEventListener("click",()=>closeModal("settlementModal"));
  $("stlModalBackdrop")?.addEventListener("click",()=>closeModal("settlementModal"));
  $("settlementForm")?.addEventListener("submit",saveSettlement);

  /* ── REPORTS ── */
  $("exportReportBtn")?.addEventListener("click",exportCSV);

  /* ── AI ── */
  $("aiSendBtn")?.addEventListener("click",sendAIMessage);
  $("aiInput")?.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendAIMessage();}});
  $("aiQuickBtns")?.querySelectorAll(".ai-qbtn").forEach(btn=>{
    btn.addEventListener("click",()=>{const inp=$("aiInput");if(inp){inp.value=btn.dataset.prompt;sendAIMessage();}});
  });

  /* ── MATTERS FILTER TABS ── */
  $("mattersFilterTabs")?.addEventListener("click",e=>{
    const btn=e.target.closest(".ftab"); if(!btn) return;
    state.mattersFilter=btn.dataset.status||"All";
    document.querySelectorAll("#mattersFilterTabs .ftab").forEach(b=>b.classList.remove("active"));
    btn.classList.add("active");
    renderCards("mattersClientCards",state.mattersFilter,state.searchTerm);
  });

  /* ── DASHBOARD FILTER TABS ── */
  $("filterTabs")?.addEventListener("click",e=>{
    const btn=e.target.closest(".ftab"); if(!btn) return;
    state.clientFilter=btn.dataset.status||"All";
    document.querySelectorAll("#filterTabs .ftab").forEach(b=>b.classList.remove("active"));
    btn.classList.add("active");
    renderCards("clientCards",state.clientFilter,state.searchTerm);
  });

  /* ── SEARCH ── */
  $("clientSearch")?.addEventListener("input",debounce(e=>{
    state.searchTerm=e.target.value.trim().toLowerCase();
    renderCards("clientCards",state.clientFilter,state.searchTerm);
    renderCards("mattersClientCards",state.mattersFilter,state.searchTerm);
  },200));

  /* ── LOCK OUT ── */
  $("lockOutBtn")?.addEventListener("click",async()=>{
    try{localStorage.clear();sessionStorage.clear();await firebase.auth().signOut();window.location.replace("login.html");}
    catch{alert("Logout failed. Please try again.");}
  });

  /* ── BOOT ── */
  await populateEmployeeSelect();
  await loadFirestore();
  renderAll();
  console.log("✅ Msamo SaaS v5 loaded — Dashboard · Matters · Branches · Settlements · Reports · Automation · AI");
});

window.msamo={state,openDetail,showCaseDetails,undo,redo,saveClient,renderReports,renderSettlements};
