import { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  Activity, CalendarDays, ChartNoAxesCombined, Check, ChevronDown, CircleHelp,
  ClipboardList, Clock3, Flower2, LayoutDashboard, LogOut, Mail, Menu,
  Search, Settings, ShieldCheck, Users, UserRound, X, Bell, Plus, ArrowUpRight
} from "lucide-react";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const loginEmail = import.meta.env.VITE_ADMIN_LOGIN_EMAIL || "namuun-admin@namuun.local";
const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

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

function Login({ onLogin }) {
  const [username, setUsername] = useState("Namuun");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setError("");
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
        <span className="eyebrow">ADMIN PORTAL</span>
        <h2>Тавтай морилно уу</h2>
        <p className="muted">Үргэлжлүүлэхийн тулд бүртгэлээрээ нэвтэрнэ үү.</p>
        <label>Нэвтрэх нэр</label>
        <div className="input-wrap"><UserRound size={17}/><input value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" placeholder="Нэвтрэх нэр"/></div>
        <label>Нууц үг</label>
        <div className="input-wrap"><ShieldCheck size={17}/><input type={showPassword ? "text" : "password"} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" placeholder="Нууц үгээ оруулна уу"/><button className="show-pass" type="button" onClick={()=>setShowPassword(v=>!v)}>{showPassword ? "Нуух" : "Харах"}</button></div>
        {error && <div className="error-box" role="alert">{error}</div>}
        <button className="primary-btn login-btn" disabled={busy || !password}>{busy ? "Шалгаж байна..." : "Нэвтрэх"} <ArrowUpRight size={17}/></button>
        <div className="secure-note"><ShieldCheck size={15}/> Зөвхөн эрх бүхий ажилтнууд нэвтрэх боломжтой</div>
      </form>
      <span className="login-footer">Namuun Management System · Secure workspace</span>
    </section>
  </main>;
}

function Dashboard({ profile, onLogout }) {
  const [page, setPage] = useState("dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);
  const [todayCount, setTodayCount] = useState(0);
  const [weekCount, setWeekCount] = useState(0);
  const [psychCount, setPsychCount] = useState(0);

  useEffect(() => {
    let alive = true;
    async function load() {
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
  }, []);

  const current = titles[page];
  const filteredPending = useMemo(() => pending.filter(b =>
    [b.clients?.full_name,b.services?.name,b.psychologists?.display_name].join(" ").toLowerCase().includes(search.toLowerCase())
  ), [pending,search]);

  async function updateBooking(id, status) {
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
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMobileOpen(true)}><Menu size={21}/></button><div className="crumb">Namuun <span>/</span> {current[0]}</div><div className="top-actions"><button className="icon-btn" aria-label="Мэдэгдэл"><Bell size={18}/>{pending.length>0&&<i/>}</button><div className="user-chip"><div className="avatar">N</div><div><strong>{profile.full_name || "Namuun"}</strong><span>Administrator</span></div><ChevronDown size={15}/></div></div></header>
      <div className="page-content">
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
        </> : <section className="content-card section-placeholder"><div className="placeholder-icon">{(() => {const Icon=navigation.find(n=>n.id===page)?.icon || Activity;return <Icon size={26}/>})()}</div><h3>{current[0]}</h3><p>{current[1]}</p><span className="coming-soon">Дараагийн хөгжүүлэлтийн хэсэг</span></section>}
        <footer className="app-footer"><span>© 2026 Namuun Management System</span><span>Нууцлалтай ажлын орчин <ShieldCheck size={13}/></span></footer>
      </div>
    </main>
  </div>;
}

function Stat({icon:Icon,label,value,note}) {
  return <div className="stat-card"><div className="stat-top"><div className="stat-icon"><Icon size={19}/></div><span className="stat-dots">•••</span></div><div className="stat-value">{value}</div><strong>{label}</strong><span className="stat-note">{note}</span></div>;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    if (!supabase) { setChecking(false); return; }
    supabase.auth.getSession().then(async ({data}) => {
      if (data.session) {
        const {data:profile}=await supabase.from("profiles").select("id,full_name,role,is_active").eq("id",data.session.user.id).maybeSingle();
        if (profile?.is_active && ["super_admin","admin"].includes(profile.role)) setSession({user:data.session.user,profile});
        else await supabase.auth.signOut();
      }
      setChecking(false);
    });
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{if(!next)setSession(null);});
    return ()=>subscription.unsubscribe();
  },[]);
  async function logout(){if(supabase) await supabase.auth.signOut();setSession(null);}
  if (checking) return <div className="loading-screen"><div className="brand-mark"><Flower2/></div><span>Аюулгүй нэвтрэлтийг шалгаж байна...</span></div>;
  return session ? <Dashboard profile={session.profile} onLogout={logout}/> : <Login onLogin={setSession}/>;
}