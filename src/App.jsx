import brandMark from './assets/sonsogch-mark.png';
import { useEffect, useMemo, useState } from "react";
import { WorkspacePage } from "./Workspace.jsx";
import { SecureLogin, StaffAccess } from "./Auth.jsx";
import {
  Activity, CalendarDays, ChartNoAxesCombined, Check, ChevronDown, CircleHelp,
  ClipboardList, Clock3, Flower2, LayoutDashboard, LogOut, Mail, Menu,
  Search, Settings, ShieldCheck, Users, UserRound, X, Bell, Plus, ArrowUpRight
} from "lucide-react";

// Demo is enabled on the isolated project host only, never on namuun.site.
const DEMO_MODE = (window.location.hostname === "jaybee-studio.github.io" && window.location.pathname.startsWith("/admin-psychologist/")) || (import.meta.env.DEV && new URLSearchParams(location.search).get("mode") === "demo");
const navigation = [
  { id: "dashboard", label: "Ерөнхий тойм", icon: LayoutDashboard },
  { id: "calendar", label: "Цагийн календарь", icon: CalendarDays },
  { id: "website_requests", label: "Веб хүсэлтүүд", icon: ClipboardList },
  { id: "bookings", label: "Захиалгууд", icon: ClipboardList },
  { id: "clients", label: "Үйлчлүүлэгчид", icon: Users },
  { id: "psychologists", label: "Сэтгэл зүйчид", icon: UserRound },
  { id: "statistics", label: "Статистик", icon: ChartNoAxesCombined },
  { id: "notifications", label: "Мэдэгдэл", icon: Bell },
  { id: "settings", label: "Тохиргоо", icon: Settings },
  { id: "access", label: "Ажилтны эрх", icon: ShieldCheck },
];

const titles = {
  dashboard: ["Ерөнхий тойм", "Өнөөдрийн ажлын явцыг нэг дороос хянах"],
  calendar: ["Цагийн календарь", "Сэтгэл зүйчдийн цагийн хуваарь"],
  website_requests: ["Веб хүсэлтүүд", "Сайтаас ирсэн баталгаажаагүй хүсэлтийг хянах, хуваарилах"],
  bookings: ["Захиалгууд", "Ирсэн хүсэлтийг хянаж баталгаажуулах"],
  clients: ["Үйлчлүүлэгчид", "Үйлчлүүлэгчийн бүртгэл ба уулзалтын түүх"],
  psychologists: ["Сэтгэл зүйчид", "Багийн гишүүд болон ажлын ачаалал"],
  statistics: ["Статистик", "Үйл ажиллагааны тайлан, үзүүлэлтүүд"],
  notifications: ["Мэдэгдэл", "Имэйл болон системийн мэдэгдлүүд"],
  settings: ["Тохиргоо", "Системийн үндсэн тохиргоо"],
  access: ["Ажилтны эрх", "Зөвшөөрөгдсөн хэрэглэгчдийн удирдлага"],
};

function Login({onLogin}) {
  return <main className="login-shell"><section className="login-art"><div className="brand-mark"><img src={brandMark} alt="Сайн сонсогч"/></div><div className="art-copy"><span className="eyebrow">САЙН СОНСОГЧ</span><h1>Тайван орчин.<br/>Нэгдсэн удирдлага.</h1><p>Сэтгэл зүйн үйлчилгээний өдөр тутмын ажлын орчин.</p></div><div className="art-bottom"><span>Care · Clarity · Balance</span><span>© Сайн сонсогч</span></div></section><section className="login-panel"><div className="login-card"><div className="login-icon"><ShieldCheck size={24}/></div><span className="eyebrow">ADMIN PORTAL · DEMO</span><h2>Тавтай морилно уу</h2><p>Зөвхөн зохиомол жишээ мэдээлэл.</p><button className="primary-btn login-btn" onClick={()=>onLogin({profile:{full_name:"Демо админ",role:"super_admin"}})}>Демо нэвтрэх <ArrowUpRight size={17}/></button><div className="secure-note">Бодит өгөгдөлтэй холбогдохгүй.</div></div></section></main>;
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

function Dashboard({ profile, onLogout, client: supabase }) {
  const [page, setPage] = useState(profile.role==="psychologist"?"calendar":"dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState([]);
  const [pendingCount,setPendingCount]=useState(0);
  const [refreshKey,setRefreshKey]=useState(0);
  const [demoBookings, setDemoBookings] = useState(() => DEMO_BOOKINGS.map(b => ({...b})));
  const [loading, setLoading] = useState(true);
  const [dashError,setDashError]=useState("");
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
        setPendingCount(demoBookings.filter(b=>b.status==="pending").length);
        setLoading(false);
        return;
      }
      if (!supabase || profile.role==="psychologist") { setLoading(false); return; }
      const now = new Date();
      const d=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Ulaanbaatar",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
      const start = new Date(d+"T00:00:00+08:00");
      const end = new Date(start.getTime()+86400000);
      const week = new Date(start.getTime()+7*86400000);
      const [today, allWeek, psychs, waiting, waitingCount] = await Promise.all([
        supabase.from("bookings").select("id", {count:"exact",head:true}).gte("start_at",start.toISOString()).lt("start_at",end.toISOString()).neq("status","cancelled"),
        supabase.from("bookings").select("id", {count:"exact",head:true}).gte("start_at",start.toISOString()).lt("start_at",week.toISOString()).neq("status","cancelled"),
        supabase.from("psychologists").select("id", {count:"exact",head:true}).eq("is_available",true),
        supabase.from("bookings").select("id, start_at, status, clients(full_name), services(name), psychologists(display_name)").eq("status","pending").order("created_at",{ascending:false}).limit(5),
        supabase.from("bookings").select("id",{count:"exact",head:true}).eq("status","pending")
      ]);
      if (!alive) return;
      if([today,allWeek,psychs,waiting,waitingCount].some(r=>r.error)){setDashError("Серверийн мэдээллийг татах боломжгүй байна.");setLoading(false);return;}
      setDashError("");
      setTodayCount(today.count || 0); setWeekCount(allWeek.count || 0);
      setPsychCount(psychs.count || 0); setPending(waiting.data || []); setPendingCount(waitingCount.count || 0);
      setLoading(false);
    }
    load();
    return () => { alive = false; };
  }, [demoBookings,refreshKey,page]);

  const current = titles[page];
  const filteredPending = useMemo(() => pending.filter(b =>
    [b.clients?.full_name,b.services?.name,b.psychologists?.display_name].join(" ").toLowerCase().includes(search.toLowerCase())
  ), [pending,search]);

  async function updateBooking(id, status) {
    if (DEMO_MODE) {
      setDemoBookings(old=>old.map(b=>b.id===id && b.status==="pending" ? {...b,status} : b));
      return;
    }
    const { error } = await supabase.rpc("booking_manage",{p_action:status==="confirmed"?"confirm":"cancel",p_payload:{id}});
    if(error)setDashError("Захиалгын төлөв өөрчилж чадсангүй.");
    if (!error) setRefreshKey(v=>v+1);
  }

  return <div className="app-shell">
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <div className="side-brand"><div className="brand-mark small"><img src={brandMark} alt="Сайн сонсогч"/></div><div><strong>САЙН СОНСОГЧ</strong><span>MANAGEMENT</span></div><button className="mobile-close" onClick={()=>setMobileOpen(false)}><X size={18}/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav>{navigation.filter(item=>item.id==="access"?(!DEMO_MODE&&profile.role==="super_admin"):profile.role==="psychologist"? !["dashboard","settings","notifications","website_requests"].includes(item.id):true).map(item=>{const Icon=item.icon;return <button key={item.id} className={`nav-item ${page===item.id?"active":""}`} onClick={()=>{setPage(item.id);setMobileOpen(false);}}><Icon size={18}/><span>{item.label}</span>{item.id==="bookings"&&pendingCount>0&&<b className="nav-count">{pendingCount}</b>}</button>;})}</nav>
      <div className="sidebar-bottom"><div className="help-card"><CircleHelp size={18}/><strong>Тусламж хэрэгтэй юу?</strong><span>Системийн заавар</span></div><button className="nav-item logout" onClick={onLogout}><LogOut size={18}/>Гарах</button></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMobileOpen(true)}><Menu size={21}/></button><div className="crumb">Сайн сонсогч <span>/</span> {current[0]}</div><div className="top-actions"><button className="icon-btn" aria-label="Мэдэгдэл"><Bell size={18}/>{pendingCount>0&&<i/>}</button><div className="user-chip"><div className="avatar">N</div><div><strong>{profile.full_name || "Namuun"}</strong><span>{DEMO_MODE ? "ДЕМО · Жишээ өгөгдөл" : "Administrator"}</span></div><ChevronDown size={15}/></div></div></header>
      <div className="page-content">{dashError&&<div className="error-box" role="alert">{dashError}</div>}
        {DEMO_MODE && <div className="secure-note" role="status"><ShieldCheck size={15}/> ДЕМО: зөвхөн зохиомол жишээ мэдээлэл. Бодит бүртгэл хадгалахгүй.</div>}
        <div className="page-heading"><div><span className="eyebrow">OVERVIEW</span><h1>{current[0]}</h1><p>{current[1]}</p></div>{page==="bookings"&&profile.role!=="psychologist"&&<button className="primary-btn" onClick={()=>setPage("calendar")}><Plus size={17}/> Цаг төлөвлөх</button>}</div>
        {page==="dashboard" ? <>
          <div className="welcome-banner"><div><span>ӨДРИЙН МЭНД</span><h2>Өнөөдрийн ажлаа эндээс удирдаарай.</h2><p>Захиалга, цагийн хуваарь болон багийн ачааллаа нэг дороос хянах боломжтой.</p></div><div className="welcome-art"><img src={brandMark} alt="Сайн сонсогч"/></div></div>
          <div className="stat-grid">
            <Stat icon={CalendarDays} label="Өнөөдрийн захиалга" value={loading?"—":todayCount} note="Өнөөдөр товлогдсон" />
            <Stat icon={Clock3} label="Энэ долоо хоног" value={loading?"—":weekCount} note="Ирэх 7 хоногийн уулзалт" />
            <Stat icon={Users} label="Идэвхтэй сэтгэл зүйч" value={loading?"—":psychCount} note="Ажиллах боломжтой" />
            <Stat icon={ClipboardList} label="Хүлээгдэж буй хүсэлт" value={loading?"—":pendingCount} note="Админы шийдвэр хүлээж байна" />
          </div>
          <section className="content-card">
            <div className="card-heading"><div><h3>Шинэ захиалгын хүсэлтүүд</h3><p>Баталгаажуулах шаардлагатай хүсэлтүүд</p></div><button className="text-btn" onClick={()=>setPage("bookings")}>Бүгдийг харах <ArrowUpRight size={15}/></button></div>
            <div className="table-tools"><div className="search-box"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Нэр, үйлчилгээ хайх..."/></div><span className="muted small-text">{pendingCount} хүсэлт · сүүлийн 5</span></div>
            {filteredPending.length ? <div className="table-wrap"><table><thead><tr><th>ҮЙЛЧЛҮҮЛЭГЧ</th><th>ҮЙЛЧИЛГЭЭ</th><th>СЭТГЭЛ ЗҮЙЧ</th><th>ОГНОО</th><th>ҮЙЛДЭЛ</th></tr></thead><tbody>{filteredPending.map(b=><tr key={b.id}><td><strong>{b.clients?.full_name || "—"}</strong><span className="cell-sub">Шинэ хүсэлт</span></td><td>{b.services?.name || "—"}</td><td>{b.psychologists?.display_name || "Автоматаар хуваарилсан"}</td><td>{new Date(b.start_at).toLocaleString("mn-MN",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})}</td><td><div className="row-actions"><button className="approve-btn" onClick={()=>updateBooking(b.id,"confirmed")}><Check size={14}/> Батлах</button><button className="reject-btn" onClick={()=>updateBooking(b.id,"cancelled")} aria-label="Цуцлах"><X size={15}/></button></div></td></tr>)}</tbody></table></div> : <div className="empty-state"><div><Check size={22}/></div><strong>{loading?"Мэдээлэл ачаалж байна...":"Одоогоор шинэ хүсэлт алга"}</strong><span>Шинэ захиалга ирэхэд энд харагдана.</span></div>}
          </section>
        </> : page==="access" ? <StaffAccess client={supabase}/> : <WorkspacePage page={page} title={current[0]} subtitle={current[1]} demo={DEMO_MODE} supabase={supabase} profile={profile} demoBookings={demoBookings} setDemoBookings={setDemoBookings} /> }
        <footer className="app-footer"><span>© 2026 Сайн сонсогч · Удирдлагын систем</span><span>{DEMO_MODE ? "Туршилтын орчин" : "Нууцлалтай ажлын орчин"} <ShieldCheck size={13}/></span></footer>
      </div>
    </main>
  </div>;
}


function Stat({icon:Icon,label,value,note}) {
  return <div className="stat-card"><div className="stat-top"><div className="stat-icon"><Icon size={19}/></div><span className="stat-dots">•••</span></div><div className="stat-value">{value}</div><strong>{label}</strong><span className="stat-note">{note}</span></div>;
}

export default function App(){
 const [session,setSession]=useState(null);
 async function logout(){try{await session?.logout?.();}finally{setSession(null);}}
 useEffect(()=>{if(!session?.client)return;let active=true;const check=async()=>{const r=await session.client.rpc("claim_staff_access");if(active&&(r.error||!r.data?.is_active||r.data.role!==session.profile.role||r.data.auth_method!=='google'||r.data.session_required!==false||r.data.mfa_required!==false)){try{await session.logout?.();}finally{if(active)setSession(null);}}};const id=setInterval(check,60000);const expires=Date.parse(session.expiresAt||"");const timeout=Number.isFinite(expires)?setTimeout(()=>{if(active){Promise.resolve(session.logout?.()).finally(()=>{if(active)setSession(null);});}},Math.max(0,expires-Date.now())):null;const visible=()=>{if(!document.hidden)check();};document.addEventListener("visibilitychange",visible);return()=>{active=false;clearInterval(id);if(timeout)clearTimeout(timeout);document.removeEventListener("visibilitychange",visible);};},[session]);
 return session?<Dashboard profile={session.profile} client={session.client} onLogout={logout}/>:DEMO_MODE?<Login onLogin={setSession}/>:<SecureLogin onLogin={setSession}/>;
}
