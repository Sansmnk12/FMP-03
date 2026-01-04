// main.js (no-modules version) — time dropdown + submit enable
(function(){
  const { qs, fillSelect, setMsg, sanitizePhone } = window.Utils;
  const C = window.CONFIG;

  const supabaseReady =
    !!C.SUPABASE_URL && !!C.SUPABASE_ANON_KEY &&
    !C.SUPABASE_URL.includes("PASTE_SUPABASE_URL_HERE") &&
    !C.SUPABASE_ANON_KEY.includes("PASTE_SUPABASE_ANON_KEY_HERE") &&
    window.supabase && typeof window.supabase.createClient === "function";

  const client = supabaseReady ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY) : null;

  const els = {
    full_name: qs("#full_name"),
    email: qs("#email"),
    phone: qs("#phone"),
    team_name: qs("#team_name"),
    track_name: qs("#track_name"),
    day: qs("#day"),
    workshop: qs("#workshop"),
    time_slot: qs("#time_slot"),
    availabilityBox: qs("#availabilityBox"),
    spotsLeft: qs("#spotsLeft"),
    availMsg: qs("#availMsg"),
    availBadge: qs("#availBadge"),
    submittedAs: qs("#submittedAs"),
    submitBtn: qs("#submitBtn"),
    formMsg: qs("#formMsg"),
    regForm: qs("#regForm"),
  };

  let sessionMap = new Map(); // time_slot -> {id,...}
  let currentLeft = 0;

  function lockTime(lock){ els.time_slot.disabled = !!lock; }
  function setSubmitEnabled(enabled){
    els.submitBtn.disabled = !enabled;
    els.submitBtn.classList.toggle("disabled", !enabled);
  }

  // Fill static selects
  fillSelect(els.track_name, C.TRACKS.map(x=>({value:x.value, text:x.label})), "Select track / اختر المسار");
  fillSelect(els.day, C.DAYS.map(x=>({value:x.value, text:x.label})), "Select day / اختر اليوم");
  fillSelect(els.workshop, C.WORKSHOPS.map(x=>({value:x.value, text:x.label})), "Select workshop / اختر الورشة");

  function basicTimes(placeholder){
    fillSelect(els.time_slot, C.TIME_SLOTS.map(t=>({value:t.value, text:t.value, disabled:false})), placeholder || "Select time / اختر الوقت");
    lockTime(false);
  }

  basicTimes("Pick a day + workshop first");
  setSubmitEnabled(false);
  if(els.availabilityBox) els.availabilityBox.style.display = "none";

  async function getSession(day, workshop, time_slot){
    const { data, error } = await client
      .from("sessions")
      .select("id, day, workshop, time_slot")
      .eq("day", day)
      .eq("workshop", workshop)
      .eq("time_slot", time_slot)
      .maybeSingle();
    if(error) throw error;
    return data; // null if not seeded
  }

  async function spotsLeft(session_id){
    const { count, error } = await client
      .from("registrations")
      .select("*", { count: "exact", head: true })
      .eq("session_id", session_id);
    if(error) throw error;
    return Math.max(0, C.SESSION_CAPACITY - (count || 0));
  }

  function allRequiredFilled(){
    return (
      (els.full_name.value || "").trim() &&
      (els.email.value || "").trim() &&
      (els.phone.value || "").trim() &&
      (els.team_name.value || "").trim() &&
      (els.track_name.value || "").trim() &&
      (els.day.value || "").trim() &&
      (els.workshop.value || "").trim() &&
      (els.time_slot.value || "").trim()
    );
  }

  function updateAvailabilityUI(){
    const chosen = els.time_slot.value;
    if(!chosen || !sessionMap.has(chosen)){
      if(els.availabilityBox) els.availabilityBox.style.display = "none";
      setSubmitEnabled(false);
      return;
    }

    if(els.availabilityBox) els.availabilityBox.style.display = "flex";
    if(els.spotsLeft) els.spotsLeft.textContent = `${currentLeft} spots left`;

    if(currentLeft <= 0){
      if(els.availBadge){ els.availBadge.className = "badge bad"; els.availBadge.textContent = "FULL"; }
      if(els.availMsg) els.availMsg.textContent = "This slot is full — choose another time.";
      setSubmitEnabled(false);
    } else if(currentLeft <= 5){
      if(els.availBadge){ els.availBadge.className = "badge warn"; els.availBadge.textContent = "LIMITED"; }
      if(els.availMsg) els.availMsg.textContent = "Hurry — only a few spots left.";
      setSubmitEnabled(allRequiredFilled());
    } else {
      if(els.availBadge){ els.availBadge.className = "badge good"; els.availBadge.textContent = "AVAILABLE"; }
      if(els.availMsg) els.availMsg.textContent = "You’re good — you can submit now.";
      setSubmitEnabled(allRequiredFilled());
    }

    const day = els.day.value;
    const workshop = els.workshop.value;
    if(els.submittedAs) els.submittedAs.textContent = `Submitted as: workshop_session (${workshop} — ${day} — ${chosen})`;
  }

  async function refreshTimes(){
    setMsg(els.formMsg, "ok", "");
    setSubmitEnabled(false);
    sessionMap = new Map();
    currentLeft = 0;

    const day = els.day.value;
    const workshop = els.workshop.value;

    if(!day || !workshop){
      basicTimes("Pick a day + workshop first");
      if(els.availabilityBox) els.availabilityBox.style.display = "none";
      return;
    }

    if(!supabaseReady){
      basicTimes("Select time / اختر الوقت");
      if(els.availabilityBox) els.availabilityBox.style.display = "none";
      setMsg(els.formMsg, "error", "Supabase keys not set (config.js). Paste SUPABASE_URL + SUPABASE_ANON_KEY.");
      return;
    }

    const opts = [];
    for(const t of C.TIME_SLOTS){
      const s = await getSession(day, workshop, t.value);
      if(!s){
        opts.push({ value: t.value, text: `${t.value} (setup required)`, disabled: false });
        continue;
      }
      sessionMap.set(t.value, s);
      const left = await spotsLeft(s.id);
      const txt = left <= 0 ? `${t.value} (FULL)` : `${t.value} (${left} left)`;
      opts.push({ value: t.value, text: txt, disabled: left <= 0 });
    }

    fillSelect(els.time_slot, opts, "Select time / اختر الوقت");
    lockTime(false);

    if(opts.some(o => (o.text||"").includes("(setup required)"))){
      setMsg(els.formMsg, "error", "Sessions are not seeded in Supabase. Run supabase.sql once to create all Day/Workshop/Time rows.");
    }

    // If user already had a chosen time, re-evaluate
    const chosen = els.time_slot.value;
    if(chosen && sessionMap.has(chosen)){
      currentLeft = await spotsLeft(sessionMap.get(chosen).id);
    }
    updateAvailabilityUI();
  }

  async function onTimeChange(){
    setMsg(els.formMsg, "ok", "");
    const chosen = els.time_slot.value;
    if(!supabaseReady || !chosen || !sessionMap.has(chosen)){
      updateAvailabilityUI();
      return;
    }
    currentLeft = await spotsLeft(sessionMap.get(chosen).id);
    updateAvailabilityUI();
  }

  // events
  els.day.addEventListener("change", () => refreshTimes().catch(e=>setMsg(els.formMsg,"error",e.message)));
  els.workshop.addEventListener("change", () => refreshTimes().catch(e=>setMsg(els.formMsg,"error",e.message)));
  els.time_slot.addEventListener("change", () => onTimeChange().catch(e=>setMsg(els.formMsg,"error",e.message)));

  // enable submit when typing (if slot available)
  ["input","change"].forEach(evt=>{
    els.full_name.addEventListener(evt, updateAvailabilityUI);
    els.email.addEventListener(evt, updateAvailabilityUI);
    els.phone.addEventListener(evt, updateAvailabilityUI);
    els.team_name.addEventListener(evt, updateAvailabilityUI);
    els.track_name.addEventListener(evt, updateAvailabilityUI);
  });

  els.regForm.addEventListener("submit", async (ev)=>{
    ev.preventDefault();
    setMsg(els.formMsg, "ok", "");

    if(!allRequiredFilled()){
      setMsg(els.formMsg, "error", "Please complete all required fields.");
      return;
    }
    if(!supabaseReady){
      setMsg(els.formMsg, "error", "Supabase keys not set (config.js).");
      return;
    }

    const chosen = els.time_slot.value;
    const s = sessionMap.get(chosen);
    if(!s){
      setMsg(els.formMsg, "error", "Time slots not configured in Supabase yet. Please run supabase.sql in Supabase SQL Editor to seed sessions.");
      return;
    }

    // final re-check
    const left = await spotsLeft(s.id);
    if(left <= 0){
      setMsg(els.formMsg, "error", "This slot is full. Choose another time.");
      await onTimeChange();
      return;
    }

    els.submitBtn.disabled = true;
    els.submitBtn.textContent = "Submitting...";

    const payload = {
      full_name: (els.full_name.value || "").trim(),
      email: (els.email.value || "").trim().toLowerCase(),
      phone: sanitizePhone(els.phone.value),
      team_name: (els.team_name.value || "").trim(),
      track_name: els.track_name.value,
    };

    const { error } = await client.rpc("register_for_session", {
      p_session_id: s.id,
      p_full_name: payload.full_name,
      p_email: payload.email,
      p_phone: payload.phone,
      p_team_name: payload.team_name,
      p_track_name: payload.track_name
    });

    if(error){
      els.submitBtn.disabled = false;
      els.submitBtn.textContent = "Submit Registration";
      setMsg(els.formMsg, "error", error.message || "Registration failed.");
      return;
    }

    const sessionLabel = `${els.workshop.value} — ${els.day.value} — ${chosen}`;
    const url = new URL("./thankyou.html", location.href);
    url.searchParams.set("session", sessionLabel);
    url.searchParams.set("name", payload.full_name);
    url.searchParams.set("email", payload.email);
    location.href = url.toString();
  });

  // initial
  refreshTimes().catch(()=>{});
})();
