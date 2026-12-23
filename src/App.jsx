import { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  Activity, CalendarDays, ChartNoAxesCombined, Check, ChevronDown, CircleHelp,
  ClipboardList, Clock3, Flower2, LayoutDashboard, LogOut, Mail, Menu,
  Search, Settings, ShieldCheck, Users, UserRound, X, Bell, Plus, ArrowUpRight
} from "lucide-react";

// Public preview is deliberately isolated from the live authentication/data client.
const DEMO_MODE = new URLSearchParams(window.location.search).get("mode") !== "live";
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const loginEmail = import.meta.env.VITE_ADMIN_LOGIN_EMAIL || "namuun-admin@namuun.local";
let supabase = null;
let supabaseInitError = "";
try {
  if (!DEMO_MODE && supabaseUrl && supabaseAnonKey) {
    supabase = createClient(supabaseUrl, supabaseAnonKey);
  }
} catch (error) {
  supabaseInitError = error?.message || "Supabase тохиргоо буруу байна.";
  console.error("Namuun Admin Supabase initialization failed:", error);
}

const navigation = [
  { id: "dashboard", label: "Ерөнхий тойм", icon: LayoutDashboard },
  { id: "calendar", label: "Цагийн календарь", icon: CalendarDays },
  { id: "bookings", label: "Захиалгууд", icon: ClipboardList },
  { id: "clients", label: "Үйлчлүүлэгчид", icon: Users },
  { id: "psychologists", label: "Сэтгэл зүйчид", icon: UserRound },
  { id: "statistics", label: "Статистик", icon: ChartNoAxesCombined },
  { id: "notifications", label: "Мэдэгдэл", icon: Bell },
  { id: "settings", label: "Тохиргоо", icon: Settings },
];

const titles = {
  dashboard: ["Ерөнхий тойм", "Өнөөдрийн ажлын явцыг нэг дороос хянах"],
  calendar: ["Цагийн календарь", "Сэтгэл зүйчдийн цагийн хуваарь"],
  bookings: ["Захиалгууд", "Ирсэн хүсэлтийг хянаж баталгаажуулах"],
  clients: ["Үйлчлүүлэгчид", "Үйлчлүүлэгчийн бүртгэл ба уулзалтын түүх"],
  psychologists: ["Сэтгэл зүйчид", "Багийн гишүүд болон ажлын ачаалал"],
  statistics: ["Статистик", "Үйл ажиллагааны тайлан, үзүүлэлтүүд"],
  notifications: ["Мэдэгдэл", "Имэйл болон системийн мэдэгдлүүд"],
  settings: ["Тохиргоо", "Системийн үндсэн тохиргоо"],
};

function Login({ onLogin, recoveryMode, onRecoveryComplete }) {
  const [username, setUsername] = useState(DEMO_MODE ? "" : "Namuun");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function requestPasswordReset() {
    setError("");
    setNotice("");
    if (!supabase) { setError("Supabase тохиргоо олдсонгүй."); return; }
    if (!loginEmail || loginEmail.endsWith(".local")) {
      setError("Админы бодит имэйлийг GitHub Secrets дахь VITE_ADMIN_LOGIN_EMAIL утгад тохируулна уу.");
      return;
    }
    setBusy(true);
    const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}?mode=live`;
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(loginEmail, { redirectTo });
    if (resetError) setError(resetError.message);
    else setNotice("Нууц үг шинэчлэх холбоосыг админы имэйл рүү илгээлээ. Имэйл доторх хамгийн сүүлийн холбоосыг нээнэ үү.");
    setBusy(false);
  }

  async function updatePassword(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    if (newPassword.length < 8) { setError("Нууц үг дор хаяж 8 тэмдэгт байх шаардлагатай."); return; }
    if (newPassword !== confirmPassword) { setError("Оруулсан хоёр нууц үг таарахгүй байна."); return; }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
    if (updateError) {
      setError(updateError.message);
      setBusy(false);
      return;
    }
    await supabase.auth.signOut();
    onRecoveryComplete?.();
    setNotice("Нууц үг амжилттай шинэчлэгдлээ. Одоо шинэ нууц үгээрээ нэвтэрнэ үү.");
    setPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setBusy(false);
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (DEMO_MODE) {
      if (username.trim() || password) {
        setError("Демо горимд нэвтрэх нэр болон нууц үгийг хоосон үлдээнэ үү.");
        return;
      }
      onLogin({ demo: true, profile: { full_name: "Демо админ" } });
      return;
    }
    if (username.trim().toLowerCase() !== "namuun") {
      setError("Нэвтрэх нэр эсвэл нууц үг буруу байна.");
      return;
    }
    if (!supabase) {
      setError("Нэвтрэлтийн сервер тохируулагдаагүй байна. Админ Supabase тохиргоог хийх шаардлагатай.");
      return;
    }
    setBusy(true);
    const { data, error: authError } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password,
    });
    if (authError || !data.user) {
      setError("Нэвтрэх нэр эсвэл нууц үг буруу байна.");
      setBusy(false);
      return;
    }
    const { data: profile, error: profileError } = await supabase
      .from("profiles").select("id, full_name, role, is_active")
      .eq("id", data.user.id).maybeSingle();
    if (profileError || !profile || !profile.is_active || !["super_admin", "admin"].includes(profile.role)) {
      await supabase.auth.signOut();
      setError("Энэ хэрэглэгчид Admin эрх олгогдоогүй байна.");
      setBusy(false);
      return;
    }
    onLogin({ user: data.user, profile });
    setBusy(false);
  }

  return <main className="login-shell">
    <section className="login-art">
      <div className="brand-mark"><Flower2 size={27}/></div>
      <div className="art-copy">
        <span className="eyebrow">NAMUUN PSYCHOLOGIST</span>
        <h1>Тайван орчин.<br/>Нэгдсэн удирдлага.</h1>
        <p>Сэтгэл зүйн үйлчилгээний өдөр тутмын ажлыг илүү цэгцтэй, ойлгомжтой удирдах орчин.</p>
      </div>
      <div className="art-bottom"><span>Care · Clarity · Balance</span><span>© Namuun</span></div>
      <div className="art-orb orb-one"/><div className="art-orb orb-two"/>
    </section>
    <section className="login-panel">
      <form className="login-card" onSubmit={submit}>
        <div className="login-icon"><ShieldCheck size={24}/></div>
        <span className="eyebrow">{DEMO_MODE ? "ADMIN PORTAL · DEMO" : "ADMIN PORTAL"}</span>
        <h2>Тавтай морилно уу</h2>
        <p className="muted">{DEMO_MODE ? "Демо горим. Нэвтрэх нэр, нууц үгийг хоосон үлдээгээд нэвтэрнэ үү." : "Үргэлжлүүлэхийн тулд бүртгэлээрээ нэвтэрнэ үү."}</p>
        {recoveryMode ? <>
          <p className="muted">Шинэ нууц үгээ хоёр удаа оруулна уу.</p>
          <label>Шинэ нууц үг</label>
          <div className="input-wrap"><ShieldCheck size={17}/><input type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} autoComplete="new-password" placeholder="Дор хаяж 8 тэмдэгт"/></div>
          <label>Шинэ нууц үг давтах</label>
          <div className="input-wrap"><ShieldCheck size={17}/><input type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} autoComplete="new-password" placeholder="Нууц үгээ дахин оруулна уу"/></div>
          {error && <div className="error-box" role="alert">{error}</div>}
          {notice && <div className="secure-note" role="status">{notice}</div>}
          <button className="primary-btn login-btn" type="button" disabled={busy || !newPassword || !confirmPassword} onClick={updatePassword}>{busy ? "Хадгалж байна..." : "Шинэ нууц үг хадгалах"} <ArrowUpRight size={17}/></button>
        </> : <>
          <label>Нэвтрэх нэр</label>
          <div className="input-wrap"><UserRound size={17}/><input value={username} onChange={e=>setUsername(e.target.value)} autoComplete={DEMO_MODE ? "off" : "username"} placeholder="Нэвтрэх нэр"/></div>
          <label>Нууц үг</label>
          <div className="input-wrap"><ShieldCheck size={17}/><input type={showPassword ? "text" : "password"} value={password} onChange={e=>setPassword(e.target.value)} autoComplete={DEMO_MODE ? "new-password" : "current-password"} placeholder="Нууц үгээ оруулна уу"/><button className="show-pass" type="button" onClick={()=>setShowPassword(v=>!v)}>{showPassword ? "Нуух" : "Харах"}</button></div>
          {error && <div className="error-box" role="alert">{error}</div>}
          {notice && <div className="secure-note" role="status">{notice}</div>}
          <button className="primary-btn login-btn" disabled={busy || (!DEMO_MODE && !password)}>{busy ? "Шалгаж байна..." : DEMO_MODE ? "Демо нэвтрэх" : "Нэвтрэх"} <ArrowUpRight size={17}/></button>
          {!DEMO_MODE && <button type="button" className="show-pass" style={{marginTop:14, width:"100%"}} disabled={busy} onClick={requestPasswordReset}>Нууц үгээ мартсан уу? Сэргээх холбоос авах</button>}
        </>}
        <div className="secure-note"><ShieldCheck size={15}/> {DEMO_MODE ? "Бодит үйлчлүүлэгчийн өгөгдөл ашиглахгүй." : "Зөвхөн эрх бүхий ажилтнууд нэвтрэх боломжтой"}</div>
      </form>
      <span className="login-footer">Namuun Management System · Secure workspace</span>
    </section>
  </main>;
}

// All demo records are fabricated and exist only in this browser's memory.
const demoDate = (day, hour) => {
  const date = new Date();
  date.setDate(date.getDate() + day);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
};
const DEMO_BOOKINGS = [
  {id:"demo-b1", start_at:demoDate(0,10), end_at:demoDate(0,11), status:"pending", clients:{full_name:"Жишээ үйлчлүүлэгч 01",phone:"—"},services:{name:"Ганцаарчилсан зөвлөгөө"},psychologists:{display_name:"Демо сэтгэл зүйч 01"}},
  {id:"demo-b2", start_at:demoDate(0,14), end_at:demoDate(0,15), status:"pending", clients:{full_name:"Жишээ үйлчлүүлэгч 02",phone:"—"},services:{name:"Анхаарал төвлөрүүлэх дасгал"},psychologists:{display_name:"Демо сэтгэл зүйч 02"}},
  {id:"demo-b3", start_at:demoDate(2,11), end_at:demoDate(2,12), status:"confirmed", clients:{full_name:"Жишээ үйлчлүүлэгч 03",phone:"—"},services:{name:"Ганцаарчилсан зөвлөгөө"},psychologists:{display_name:"Демо сэтгэл зүйч 01"}}
];
const DEMO_ROWS = {
  clients: DEMO_BOOKINGS.map((b,i)=>({id:"demo-c"+i,full_name:b.clients.full_name,phone:"—",email:"—",created_at:demoDate(-3,10)})),
  psychologists: [1,2].map(i=>({id:"demo-p"+i,display_name:"Демо сэтгэл зүйч 0"+i,specialties:["Жишээ чиглэл"],is_available:true})),
  notifications: [{id:"demo-n1",recipient:"Жишээ үйлчлүүлэгч 01",type:"Демо мэдэгдэл",status:"queued",scheduled_at:demoDate(0,9)}],
  settings: [{id:"demo-s1",name:"Демо үйлчилгээ",duration_minutes:60,price:null,is_active:true}]
};

function Dashboard({ profile, onLogout }) {
  const [page, setPage] = useState("dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState([]);
  const [demoBookings, setDemoBookings] = useState(() => DEMO_BOOKINGS.map(b => ({...b})));
  const [loading, setLoading] = useState(true);
  const [todayCount, setTodayCount] = useState(0);
  const [weekCount, setWeekCount] = useState(0);
  const [psychCount, setPsychCount] = useState(0);

  useEffect(() => {
    let alive = true;
    async function load() {
      if (DEMO_MODE) {
        setTodayCount(demoBookings.filter(b=>b.start_at.slice(0,10)===demoDate(0,10).slice(0,10)&&b.status!=="cancelled").length);
        setWeekCount(demoBookings.filter(b=>b.status!=="cancelled").length);
        setPsychCount(DEMO_ROWS.psychologists.length);
        setPending(demoBookings.filter(b=>b.status==="pending"));
        setLoading(false);
        return;
      }
      if (!supabase) { setLoading(false); return; }
      const now = new Date();
      const start = new Date(now); start.setHours(0,0,0,0);
      const end = new Date(start); end.setDate(end.getDate()+1);
      const week = new Date(start); week.setDate(week.getDate()+7);
      const [today, allWeek, psychs, waiting] = await Promise.all([
        supabase.from("bookings").select("id", {count:"exact",head:true}).gte("start_at",start.toISOString()).lt("start_at",end.toISOString()).neq("status","cancelled"),
        supabase.from("bookings").select("id", {count:"exact",head:true}).gte("start_at",start.toISOString()).lt("start_at",week.toISOString()).neq("status","cancelled"),
        supabase.from("psychologists").select("id", {count:"exact",head:true}).eq("is_available",true),
        supabase.from("bookings").select("id, start_at, status, clients(full_name), services(name), psychologists(display_name)").eq("status","pending").order("created_at",{ascending:false}).limit(5)
      ]);
      if (!alive) return;
      setTodayCount(today.count || 0); setWeekCount(allWeek.count || 0);
      setPsychCount(psychs.count || 0); setPending(waiting.data || []);
      setLoading(false);
    }
    load();
    return () => { alive = false; };
  }, [demoBookings]);

  const current = titles[page];
  const filteredPending = useMemo(() => pending.filter(b =>
    [b.clients?.full_name,b.services?.name,b.psychologists?.display_name].join(" ").toLowerCase().includes(search.toLowerCase())
  ), [pending,search]);

  async function updateBooking(id, status) {
    if (DEMO_MODE) {
      setDemoBookings(old=>old.map(b=>b.id===id && b.status==="pending" ? {...b,status} : b));
      return;
    }
    const { error } = await supabase.from("bookings").update({status}).eq("id",id).eq("status","pending");
    if (!error) setPending(old=>old.filter(b=>b.id!==id));
  }

  return <div className="app-shell">
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <div className="side-brand"><div className="brand-mark small"><Flower2 size={21}/></div><div><strong>NAMUUN</strong><span>MANAGEMENT</span></div><button className="mobile-close" onClick={()=>setMobileOpen(false)}><X size={18}/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav>{navigation.map(item=>{const Icon=item.icon;return <button key={item.id} className={`nav-item ${page===item.id?"active":""}`} onClick={()=>{setPage(item.id);setMobileOpen(false);}}><Icon size={18}/><span>{item.label}</span>{item.id==="bookings"&&pending.length>0&&<b className="nav-count">{pending.length}</b>}</button>;})}</nav>
      <div className="sidebar-bottom"><div className="help-card"><CircleHelp size={18}/><strong>Тусламж хэрэгтэй юу?</strong><span>Системийн заавар</span></div><button className="nav-item logout" onClick={onLogout}><LogOut size={18}/>Гарах</button></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMobileOpen(true)}><Menu size={21}/></button><div className="crumb">Namuun <span>/</span> {current[0]}</div><div className="top-actions"><button className="icon-btn" aria-label="Мэдэгдэл"><Bell size={18}/>{pending.length>0&&<i/>}</button><div className="user-chip"><div className="avatar">N</div><div><strong>{profile.full_name || "Namuun"}</strong><span>{DEMO_MODE ? "ДЕМО · Жишээ өгөгдөл" : "Administrator"}</span></div><ChevronDown size={15}/></div></div></header>
      <div className="page-content">
        {DEMO_MODE && <div className="secure-note" role="status"><ShieldCheck size={15}/> ДЕМО: зөвхөн зохиомол жишээ мэдээлэл. Бодит бүртгэл хадгалахгүй.</div>}
        <div className="page-heading"><div><span className="eyebrow">OVERVIEW</span><h1>{current[0]}</h1><p>{current[1]}</p></div>{page==="bookings"&&<button className="primary-btn" onClick={()=>setPage("calendar")}><Plus size={17}/> Цаг төлөвлөх</button>}</div>
        {page==="dashboard" ? <>
          <div className="welcome-banner"><div><span>ӨДРИЙН МЭНД</span><h2>Өнөөдрийн ажлаа эндээс удирдаарай.</h2><p>Захиалга, цагийн хуваарь болон багийн ачааллаа нэг дороос хянах боломжтой.</p></div><div className="welcome-art"><Flower2 size={76}/></div></div>
          <div className="stat-grid">
            <Stat icon={CalendarDays} label="Өнөөдрийн захиалга" value={loading?"—":todayCount} note="Өнөөдөр товлогдсон" />
            <Stat icon={Clock3} label="Энэ долоо хоног" value={loading?"—":weekCount} note="Ирэх 7 хоногийн уулзалт" />
            <Stat icon={Users} label="Идэвхтэй сэтгэл зүйч" value={loading?"—":psychCount} note="Ажиллах боломжтой" />
            <Stat icon={ClipboardList} label="Хүлээгдэж буй хүсэлт" value={loading?"—":pending.length} note="Админы шийдвэр хүлээж байна" />
          </div>
          <section className="content-card">
            <div className="card-heading"><div><h3>Шинэ захиалгын хүсэлтүүд</h3><p>Баталгаажуулах шаардлагатай хүсэлтүүд</p></div><button className="text-btn" onClick={()=>setPage("bookings")}>Бүгдийг харах <ArrowUpRight size={15}/></button></div>
            <div className="table-tools"><div className="search-box"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Нэр, үйлчилгээ хайх..."/></div><span className="muted small-text">{pending.length} хүсэлт</span></div>
            {filteredPending.length ? <div className="table-wrap"><table><thead><tr><th>ҮЙЛЧЛҮҮЛЭГЧ</th><th>ҮЙЛЧИЛГЭЭ</th><th>СЭТГЭЛ ЗҮЙЧ</th><th>ОГНОО</th><th>ҮЙЛДЭЛ</th></tr></thead><tbody>{filteredPending.map(b=><tr key={b.id}><td><strong>{b.clients?.full_name || "—"}</strong><span className="cell-sub">Шинэ хүсэлт</span></td><td>{b.services?.name || "—"}</td><td>{b.psychologists?.display_name || "Автоматаар хуваарилсан"}</td><td>{new Date(b.start_at).toLocaleString("mn-MN",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})}</td><td><div className="row-actions"><button className="approve-btn" onClick={()=>updateBooking(b.id,"confirmed")}><Check size={14}/> Батлах</button><button className="reject-btn" onClick={()=>updateBooking(b.id,"cancelled")} aria-label="Цуцлах"><X size={15}/></button></div></td></tr>)}</tbody></table></div> : <div className="empty-state"><div><Check size={22}/></div><strong>{loading?"Мэдээлэл ачаалж байна...":"Одоогоор шинэ хүсэлт алга"}</strong><span>Шинэ захиалга ирэхэд энд харагдана.</span></div>}
          </section>
        </> : <WorkspacePage page={page} title={current[0]} subtitle={current[1]} demoBookings={demoBookings} /> }
        <footer className="app-footer"><span>© 2026 Namuun Management System</span><span>{DEMO_MODE ? "Туршилтын орчин" : "Нууцлалтай ажлын орчин"} <ShieldCheck size={13}/></span></footer>
      </div>
    </main>
  </div>;
}


function WorkspacePage({ page, title, subtitle, demoBookings }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true); setError("");
      if (DEMO_MODE) {
        setRows(["calendar","bookings","statistics"].includes(page) ? demoBookings : DEMO_ROWS[page] || []);
        setLoading(false);
        return;
      }
      if (!supabase) { setRows([]); setLoading(false); return; }
      const requests = {
        calendar: () => supabase.from("bookings").select("id,start_at,end_at,status,clients(full_name,phone),services(name),psychologists(display_name)").order("start_at",{ascending:true}).limit(100),
        bookings: () => supabase.from("bookings").select("id,start_at,end_at,status,source,clients(full_name,phone),services(name),psychologists(display_name)").order("created_at",{ascending:false}).limit(100),
        clients: () => supabase.from("clients").select("id,full_name,phone,email,created_at").order("created_at",{ascending:false}).limit(100),
        psychologists: () => supabase.from("psychologists").select("id,display_name,specialties,is_available,created_at").order("display_name").limit(100),
        statistics: () => supabase.from("bookings").select("id,status,start_at").limit(1000),
        notifications: () => supabase.from("notification_jobs").select("id,recipient,type,status,scheduled_at,sent_at").order("created_at",{ascending:false}).limit(100),
        settings: () => supabase.from("services").select("id,name,description,duration_minutes,price,is_active").order("name")
      };
      const {data,error:err} = await (requests[page] || requests.bookings)();
      if (!alive) return;
      if (err) setError("Мэдээлэл татахад алдаа гарлаа. Supabase хүснэгт болон эрхийн тохиргоог шалгана уу.");
      setRows(data || []); setLoading(false);
    }
    load(); return () => { alive = false; };
  }, [page,demoBookings]);
  const filtered = rows.filter(r => JSON.stringify(r).toLowerCase().includes(query.toLowerCase()));
  const cols = {
    calendar: [["start_at","Огноо"],["clients.full_name","Үйлчлүүлэгч"],["services.name","Үйлчилгээ"],["psychologists.display_name","Сэтгэл зүйч"],["status","Төлөв"]],
    bookings: [["start_at","Цаг"],["clients.full_name","Үйлчлүүлэгч"],["clients.phone","Утас"],["services.name","Үйлчилгээ"],["psychologists.display_name","Сэтгэл зүйч"],["status","Төлөв"]],
    clients: [["full_name","Нэр"],["phone","Утас"],["email","Имэйл"],["created_at","Бүртгүүлсэн"]],
    psychologists: [["display_name","Нэр"],["specialties","Чиглэл"],["is_available","Идэвхтэй"]],
    notifications: [["recipient","Хүлээн авагч"],["type","Төрөл"],["status","Төлөв"],["scheduled_at","Төлөвлөсөн цаг"]],
    settings: [["name","Үйлчилгээ"],["duration_minutes","Үргэлжлэх хугацаа"],["price","Үнэ (₮)"],["is_active","Идэвхтэй"]]
  };
  const value = (obj,path) => path.split(".").reduce((v,k)=>v?.[k],obj);
  const label = v => v === true ? "Идэвхтэй" : v === false ? "Идэвхгүй" : Array.isArray(v) ? v.join(", ") : v == null ? "—" : typeof v === "string" && (v.includes("T") || v.endsWith("Z")) ? new Date(v).toLocaleString("mn-MN",{year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}) : String(v);
  const statusText = s => ({pending:"Хүлээгдэж буй",confirmed:"Баталгаажсан",completed:"Дууссан",cancelled:"Цуцалсан",expired:"Хугацаа дууссан",queued:"Дараалалд",sent:"Илгээгдсэн",failed:"Алдаатай",processing:"Боловсруулж байна"}[s] || s);
  return <section className="content-card workspace-card">
    <div className="card-heading"><div><h3>{title}</h3><p>{subtitle}</p></div><span className="muted small-text">{rows.length} бүртгэл</span></div>
    {page === "statistics" ? <div className="workspace-stats">
      {["pending","confirmed","completed","cancelled"].map(s=><div className="mini-stat" key={s}><span>{statusText(s)}</span><strong>{rows.filter(r=>r.status===s).length}</strong></div>)}
      <div className="mini-stat"><span>Нийт захиалга</span><strong>{rows.length}</strong></div>
      <p className="muted small-text">{DEMO_MODE ? "Демо жишээ өгөгдлөөс тооцсон үзүүлэлт." : "Үзүүлэлтүүд Supabase дахь захиалгын бүртгэлээс тооцогдоно."}</p>
    </div> : <>
      <div className="table-tools"><div className="search-box"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Бүртгэлээс хайх..."/></div><span className="muted small-text">{filtered.length} үр дүн</span></div>
      {loading ? <div className="empty-state"><strong>Мэдээлэл ачаалж байна...</strong></div> : error ? <div className="error-box">{error}</div> : filtered.length ? <div className="table-wrap"><table><thead><tr>{(cols[page]||[]).map(c=><th key={c[0]}>{c[1]}</th>)}</tr></thead><tbody>{filtered.map(r=><tr key={r.id}>{(cols[page]||[]).map(c=><td key={c[0]}>{c[0]==="status" ? statusText(value(r,c[0])) : label(value(r,c[0]))}</td>)}</tr>)}</tbody></table></div> : <div className="empty-state"><div><ClipboardList size={22}/></div><strong>Одоогоор бүртгэл алга</strong><span>Шинэ мэдээлэл нэмэгдэхэд энд харагдана.</span></div>}
    </>}
  </section>;
}

function Stat({icon:Icon,label,value,note}) {
  return <div className="stat-card"><div className="stat-top"><div className="stat-icon"><Icon size={19}/></div><span className="stat-dots">•••</span></div><div className="stat-value">{value}</div><strong>{label}</strong><span className="stat-note">{note}</span></div>;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [recoveryMode, setRecoveryMode] = useState(false);
  useEffect(() => {
    if (!supabase) { setChecking(false); return; }
    let active = true;
    let subscription;
    async function restoreSession() {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (data?.session) {
          const { data: profile, error: profileError } = await supabase
            .from("profiles")
            .select("id,full_name,role,is_active")
            .eq("id", data.session.user.id)
            .maybeSingle();
          if (profileError) throw profileError;
          if (profile?.is_active && ["super_admin","admin"].includes(profile.role)) {
            if (active) setSession({ user: data.session.user, profile });
          } else {
            await supabase.auth.signOut();
          }
        }
      } catch (error) {
        console.error("Namuun Admin session restore failed:", error);
      } finally {
        if (active) setChecking(false);
      }
    }
    restoreSession();
    try {
      const result = supabase.auth.onAuthStateChange((event, next) => {
        if (!active) return;
        if (event === "PASSWORD_RECOVERY") {
          setRecoveryMode(true);
          setSession(null);
        } else if (!next) {
          setSession(null);
        }
      });
      subscription = result.data?.subscription;
    } catch (error) {
      console.error("Namuun Admin auth listener failed:", error);
    }
    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);
  async function logout(){if(supabase) await supabase.auth.signOut();setSession(null);}
  if (checking) return <div className="loading-screen"><div className="brand-mark"><Flower2/></div><span>Аюулгүй нэвтрэлтийг шалгаж байна...</span></div>;
  if (supabaseInitError) return <main className="login-shell"><section className="login-panel"><div className="login-card"><div className="login-icon"><ShieldCheck size={24}/></div><span className="eyebrow">ADMIN PORTAL</span><h2>Системийн тохиргоо шаардлагатай</h2><p className="muted">Supabase тохиргоог шалгана уу. Админ портал ачаалж чадсангүй.</p><div className="error-box">{supabaseInitError}</div></div></section></main>;
  return session && !recoveryMode
    ? <Dashboard profile={session.profile} onLogout={logout}/>
    : <Login onLogin={setSession} recoveryMode={recoveryMode} onRecoveryComplete={() => setRecoveryMode(false)}/>;
}