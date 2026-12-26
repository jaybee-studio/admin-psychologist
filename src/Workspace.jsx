import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Search, Download, Printer, X, Clock, Users, Filter, Edit3, Check, AlertCircle, RefreshCw } from "lucide-react";
import "./workspace.css";

const zone = "Asia/Ulaanbaatar";
const dateKey = value => new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
const timeKey = value => new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(value));
const today = () => dateKey(new Date());
const localISO = (date,time) => new Date(date+"T"+time+":00+08:00").toISOString();
const addDays = (date,days) => {const t = new Date(date+"T12:00:00+08:00"); t.setUTCDate(t.getUTCDate()+days);return dateKey(t);};
const weekday = date => new Date(date+"T12:00:00+08:00").getUTCDay();
const mon = date => addDays(date,-((weekday(date)+6)%7));
const labelDate = date => new Intl.DateTimeFormat("mn-MN",{timeZone:zone,year:"numeric",month:"long",day:"numeric"}).format(new Date(date+"T12:00:00+08:00"));
const monthName = date => new Intl.DateTimeFormat("mn-MN",{timeZone:zone,year:"numeric",month:"long"}).format(new Date(date+"T12:00:00+08:00"));
const weekdays = ["Да","Мя","Лх","Пү","Ба","Бя","Ня"];
const status = {pending:"Хүлээгдэж буй",confirmed:"Баталгаажсан",completed:"Дууссан",cancelled:"Цуцалсан",expired:"Хугацаа дууссан",queued:"Дараалалд",processing:"Боловсруулж буй",sent:"Илгээсэн",failed:"Алдаатай"};
const actionLabel = {confirm:"Батлах",cancel:"Цуцлах",complete:"Дуусгах"};
const money = n => Number(n||0).toLocaleString("mn-MN")+" ₮";
const id = () => "demo-"+(globalThis.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2));
const overlap = (a,b,c,d) => new Date(a)<new Date(d)&&new Date(c)<new Date(b);
const openStatus = s => s==="confirmed"||s==="pending";
const demoStaff = [{id:"demo-p1",display_name:"Демо сэтгэл зүйч 01",specialties:["Ганцаарчилсан зөвлөгөө"],is_available:true},{id:"demo-p2",display_name:"Демо сэтгэл зүйч 02",specialties:["Анхаарал төвлөрүүлэх"],is_available:true}];
const demoServices = [{id:"demo-s1",name:"Ганцаарчилсан зөвлөгөө",duration_minutes:60,price:100000,is_active:true},{id:"demo-s2",name:"Анхаарал төвлөрүүлэх дасгал",duration_minutes:45,price:60000,is_active:true}];
const defaultHours = () => Array.from({length:5},(_,i)=>({weekday:i+1,start_time:"09:00",end_time:"18:00",is_active:true}));
const demoState = {psychologists:demoStaff,services:demoServices,clients:[],working_hours:demoStaff.flatMap(p=>defaultHours().map(h=>({...h,id:id(),psychologist_id:p.id}))),availability_exceptions:[],psychologist_services:demoStaff.flatMap(p=>demoServices.map(s=>({psychologist_id:p.id,service_id:s.id}))),notification_jobs:[{id:"demo-notice",type:"booking_received",status:"queued",recipient:"Демо мэдэгдэл",scheduled_at:localISO(today(),"08:00")}],staff:[]};
const emptyData=()=>({bookings:[],psychologists:[],services:[],clients:[],working_hours:[],availability_exceptions:[],psychologist_services:[],notification_jobs:[],staff:[]});
const bookingDate=b=>dateKey(b.start_at);
const bookingName=b=>b.clients?.full_name||"Нэргүй";
const psychName = b=>b.psychologists?.display_name||"Хуваарилаагүй";
const serviceName=b=>b.services?.name||"—";
const csvValue=v=>{let t=String(v??""); if(/^[=\-+@\t\r]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';};
function exportCsv(name,head,rows) {
  const raw="\uFEFF"+[head,...rows].map(r=>r.map(csvValue).join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([raw],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download=name+".csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function Badge({value}){return <span className={"ws-badge ws-"+value}>{status[value]||value||"—"}</span>;}
function Btn({children,kind="",...props}){return <button type="button" className={"ws-btn "+kind} {...props}>{children}</button>}
function Field({label,children}){return <label className="ws-field"><span>{label}</span>{children}</label>}
function Dialog({title,onClose,children}){const closeRef=useRef(onClose),panel=useRef(null);closeRef.current=onClose;useEffect(()=>{const prev=document.activeElement;panel.current?.querySelector("button")?.focus();const key=e=>{if(e.key==="Escape")closeRef.current();if(e.key==="Tab"&&panel.current){const all=[...panel.current.querySelectorAll("button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]")];if(all.length&&e.shiftKey&&document.activeElement===all[0]){e.preventDefault();all.at(-1)?.focus();}else if(all.length&&!e.shiftKey&&document.activeElement===all.at(-1)){e.preventDefault();all[0]?.focus();}}};window.addEventListener("keydown",key);return()=>{window.removeEventListener("keydown",key);prev?.focus?.();};},[]);return <div className="ws-modal-layer"><section ref={panel} className="ws-modal" role="dialog" aria-modal="true" aria-label={title}><header><h3>{title}</h3><button aria-label="Хаах" className="ws-icon" onClick={onClose}><X size={20}/></button></header>{children}</section></div>}
function Table({headers,rows,empty="Мэдээлэл алга"}){return rows.length?<div className="ws-table-wrap"><table className="ws-table"><thead><tr>{headers.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={r.key||i}>{r.cells.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>:<div className="ws-empty"><CalendarDays size={28}/><strong>{empty}</strong><span>Сонголтоо өөрчлөх эсвэл шинэ бүртгэл нэмээрэй.</span></div>}
function dateJump(date,delta,view){if(view==="month"){let [y,m]=date.split("-").map(Number);const d=new Date(Date.UTC(y,m-1+delta,1,12));return d.toISOString().slice(0,10);}return addDays(date,delta*(view==="week"?7:1));}
function daysOf(date,view){if(view==="day")return [date];if(view==="week"){return Array.from({length:7},(_,i)=>addDays(mon(date),i));}const first=date.slice(0,7)+"-01";return Array.from({length:42},(_,i)=>addDays(mon(first),i));}
function availableSlots(data,day,filterPsych){const out=[]; for(const p of data.psychologists.filter(x=>x.is_available&&(filterPsych==="all"||filterPsych===x.id))){const serviceIds=data.psychologist_services.filter(x=>x.psychologist_id===p.id).map(x=>x.service_id);const service=data.services.find(x=>x.is_active&&serviceIds.includes(x.id));if(!service)continue; const slots=new Set(); for(const h of data.working_hours.filter(h=>h.psychologist_id===p.id&&h.is_active&&h.weekday===weekday(day))){const start=new Date(localISO(day,h.start_time.slice(0,5))).getTime(),stop=new Date(localISO(day,h.end_time.slice(0,5))).getTime(),duration=Number(service.duration_minutes)*60000;if(!duration)continue;for(let t=start;t+duration<=stop;t+=1800000){const a=new Date(t).toISOString(),b=new Date(t+duration).toISOString();if(data.bookings.some(x=>x.psychologist_id===p.id&&openStatus(x.status)&&overlap(x.start_at,x.end_at,a,b)))continue;if(data.availability_exceptions.some(x=>x.psychologist_id===p.id&&overlap(x.start_at,x.end_at,a,b)))continue;slots.add(timeKey(a));}}out.push({p,service,slots:[...slots].sort()});}return out;}
function uiError(e){const t=e?.message||String(e||"");if(/overlap|conflict|давхард/i.test(t))return "Сонгосон цагтай давхцаж байна.";if(/outside|working|available|exception|blocked/i.test(t))return "Сонгосон цаг ажиллах боломжтой хуваарьт багтахгүй байна.";if(/permission|auth|MFA|authorization/i.test(t))return "Үйлдэл хийх эрх эсвэл баталгаажуулалт шаардлагатай.";return "Үйлдэл амжилтгүй. Мэдээллээ шалгаад дахин оролдоно уу.";}
const typeLabel={booking_received:"Шинэ захиалга",booking_confirmed:"Захиалга баталгаажсан",booking_cancelled:"Цуцалсан захиалга",appointment_reminder:"Уулзалтын сануулга"};


const requestStatus={pending:"Хүлээгдэж буй",converted:"Цагт хуваарилсан",cancelled:"Цуцалсан"};
const requestStatusClass={pending:"ws-pending",converted:"ws-confirmed",cancelled:"ws-cancelled"};
const requestedTime = r => {try{return dateKey(r.requested_start_at)+" · "+timeKey(r.requested_start_at);}catch{return "Огноог шалгах шаардлагатай";}};
function localRequestTime(r){if(r.mode!=="online"||!r.timezone)return "—";try{return new Intl.DateTimeFormat("mn-MN",{timeZone:r.timezone,dateStyle:"medium",timeStyle:"short"}).format(new Date(r.requested_start_at));}catch{return "Цагийн бүсийг шалгана уу";}}
const requestMode=r=>r.mode==="online"?"Онлайн":"Биечлэн";
function demoBusinessDay(){let d=addDays(today(),1);while([0,6].includes(weekday(d)))d=addDays(d,1);return d;}
let demoWebsiteRequests=[
  {id:"demo-wr1",full_name:"Демо хүсэлт 01",phone:"Демо утас",email:"sample@example.invalid",mode:"online",timezone:"Asia/Manila",location:"Демо хот",service_name:demoServices[0].name,requested_start_at:localISO(demoBusinessDay(),"10:00"),status:"pending",created_at:new Date().toISOString()},
  {id:"demo-wr2",full_name:"Демо хүсэлт 02",phone:"Демо утас",email:"",mode:"onsite",timezone:zone,location:"",service_name:demoServices[1].name,requested_start_at:localISO(demoBusinessDay(),"14:00"),status:"pending",created_at:new Date().toISOString()}
];
const sameService=(a,b)=>String(a||"").normalize("NFKC").trim().toLowerCase()===String(b||"").normalize("NFKC").trim().toLowerCase();
const validRequestDate=(date,time)=>{try{return dateKey(localISO(date,time))===date&&timeKey(localISO(date,time))===time;}catch{return false;}};
function requestPsychs(data,serviceId){return data.psychologists.filter(p=>p.is_available&&data.psychologist_services.some(x=>x.psychologist_id===p.id&&x.service_id===serviceId));}
function requestInput(row,data){
  const s=data.services.find(x=>x.is_active&&sameService(x.name,row.service_name));
  let date=today(),time="09:00";try{date=dateKey(row.requested_start_at);time=timeKey(row.requested_start_at);}catch{}
  const psych=s?requestPsychs(data,s.id)[0]:null;
  return {service_id:s?.id||"",psychologist_id:psych?.id||"",date,time,status:"pending"};
}
function assignedRequestBooking(row,form,data){
  const service=data.services.find(s=>s.id===form.service_id&&s.is_active);
  const psych=requestPsychs(data,form.service_id).find(p=>p.id===form.psychologist_id);
  if(!service||!psych)throw Error("not available");
  if(!validRequestDate(form.date,form.time))throw Error("invalid time");
  const start=localISO(form.date,form.time),duration=Number(service.duration_minutes),end=new Date(Date.parse(start)+duration*60000).toISOString();
  if(!Number.isFinite(duration)||duration<=0||dateKey(start)!==dateKey(end))throw Error("outside working hours");
  const supported=data.working_hours.some(h=>h.psychologist_id===psych.id&&h.weekday===weekday(form.date)&&h.is_active&&form.time>=h.start_time.slice(0,5)&&timeKey(end)<=h.end_time.slice(0,5));
  if(!supported)throw Error("working hours");
  if(data.availability_exceptions.some(x=>x.psychologist_id===psych.id&&overlap(x.start_at,x.end_at,start,end)))throw Error("blocked time");
  if(data.bookings.some(x=>x.psychologist_id===psych.id&&openStatus(x.status)&&overlap(x.start_at,x.end_at,start,end)))throw Error("overlap");
  const client={id:id(),full_name:row.full_name,phone:row.phone,email:row.email||"",created_at:new Date().toISOString()};
  return {id:id(),client_id:client.id,clients:client,psychologist_id:psych.id,psychologists:psych,service_id:service.id,services:service,start_at:start,end_at:end,status:form.status,mode:row.mode,timezone:row.timezone||zone,location:row.location||"",source:"website",website_request_id:row.id};
}
function WebsiteRequestsPage({title,subtitle,demo=false,supabase,profile,demoBookings=[],setDemoBookings}){
  const canAdmin=demo||["super_admin","admin"].includes(profile?.role);
  const [data,setData]=useState(()=>({requests:[],psychologists:[],services:[],psychologist_services:[],working_hours:[],availability_exceptions:[],bookings:[]}));
  const [loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[refresh,setRefresh]=useState(0);
  const [query,setQuery]=useState(""),[filter,setFilter]=useState("pending"),[selected,setSelected]=useState(null),[dialog,setDialog]=useState(""),[form,setForm]=useState({}),[formError,setFormError]=useState(""),[busy,setBusy]=useState(false);
  const busyRef=useRef(false),mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    let active=true;setLoading(true);setError("");
    if(!canAdmin){setLoading(false);setError("Веб хүсэлтийг зөвхөн эрхтэй админ хянана.");return;}
    if(demo){
      const bookings=demoBookings.map((b,i)=>({...b,psychologist_id:b.psychologist_id||demoStaff.find(p=>p.display_name===psychName(b))?.id||"demo-p"+(i%2+1),end_at:b.end_at||new Date(new Date(b.start_at).getTime()+60*60000).toISOString()}));
      setData({requests:[...demoWebsiteRequests],psychologists:demoState.psychologists,services:demoState.services,psychologist_services:demoState.psychologist_services,working_hours:demoState.working_hours,availability_exceptions:demoState.availability_exceptions,bookings});
      setLoading(false);return;
    }
    if(!supabase){setError("Хамгаалалттай өгөгдлийн сан холбогдоогүй.");setLoading(false);return;}
    async function load(){
      try{
        // Request-only fields. Do not fetch any private journaling or mental-health assessment data.
        const [req,p,s,ps]=await Promise.all([
          supabase.from("website_requests").select("id,full_name,phone,email,mode,timezone,location,service_name,requested_start_at,status,assigned_booking_id,created_at,updated_at").order("created_at",{ascending:false}).limit(200),
          supabase.from("psychologists").select("id,display_name,is_available").limit(1000),
          supabase.from("services").select("id,name,duration_minutes,is_active").limit(1000),
          supabase.from("psychologist_services").select("psychologist_id,service_id").limit(1000)
        ]);
        if([req,p,s,ps].some(x=>x.error))throw Error("query");
        if(active){setData({requests:req.data||[],psychologists:p.data||[],services:s.data||[],psychologist_services:ps.data||[],working_hours:[],availability_exceptions:[],bookings:[]});}
      }catch{if(active){setData({requests:[],psychologists:[],services:[],psychologist_services:[],working_hours:[],availability_exceptions:[],bookings:[]});setError("Веб хүсэлт болон цагийн тохиргоог татаж чадсангүй. Эрх, серверийн төлвийг шалгана уу.");}}
      finally{if(active)setLoading(false);}
    }
    load();return()=>{active=false;};
  },[canAdmin,demo,demoBookings,refresh,supabase]);
  const rows=data.requests.filter(r=>(filter==="all"||r.status===filter)&&(!query||[r.full_name,r.phone,r.service_name,r.email].join(" ").toLowerCase().includes(query.toLowerCase())));
  const count=s=>data.requests.filter(r=>r.status===s).length;
  const close=()=>{if(!busyRef.current){setDialog("");setSelected(null);setForm({});setFormError("");}};
  const open=(r,type)=>{setSelected(r);setDialog(type);setFormError("");if(type==="assign")setForm(requestInput(r,data));else setForm({});};
  const switchService=service_id=>setForm(f=>({...f,service_id,psychologist_id:requestPsychs(data,service_id).some(p=>p.id===f.psychologist_id)?f.psychologist_id:requestPsychs(data,service_id)[0]?.id||""}));
  async function action(e,act){
    e.preventDefault();if(!canAdmin||busyRef.current||!selected||selected.status!=="pending")return;
    const requestId=selected.id;
    if(act==="assign"&&(!form.service_id||!form.psychologist_id||!["pending","confirmed"].includes(form.status)||!validRequestDate(form.date,form.time))){
      setFormError("Үйлчилгээ, мэргэжилтэн, өдөр, цаг болон төлвөө зөв сонгоно уу.");return;
    }
    if(act==="assign"&&!requestPsychs(data,form.service_id).some(p=>p.id===form.psychologist_id)){setFormError("Сонгосон үйлчилгээг хийдэг идэвхтэй сэтгэл зүйч байхгүй.");return;}
    busyRef.current=true;setBusy(true);setFormError("");setNotice("");
    try{
      if(demo){
        if(!demoWebsiteRequests.some(r=>r.id===requestId&&r.status==="pending"))throw Error("changed");
        if(act==="assign"){
          const booking=assignedRequestBooking(selected,form,data);
          if(!setDemoBookings)throw Error("demo unavailable");
          demoState.clients=[...demoState.clients,booking.clients];
          setDemoBookings(data.bookings.concat(booking));
          demoWebsiteRequests=demoWebsiteRequests.map(r=>r.id===requestId?{...r,status:"converted",assigned_booking_id:booking.id,updated_at:new Date().toISOString()}:r);
        }else demoWebsiteRequests=demoWebsiteRequests.map(r=>r.id===requestId?{...r,status:"cancelled",updated_at:new Date().toISOString()}:r);
      }else{
        if(!supabase)throw Error("authorization");
        const p_payload=act==="assign"?{id:requestId,psychologist_id:form.psychologist_id,service_id:form.service_id,start_at:localISO(form.date,form.time),status:form.status}:{id:requestId};
        const result=await supabase.rpc("website_request_manage",{p_action:act,p_payload});
        const row=Array.isArray(result.data)?result.data[0]:result.data;
        if(result.error)throw result.error;
        if(row?.id!==requestId||row.status!==(act==="assign"?"converted":"cancelled")||act==="assign"&&!row.assigned_booking_id)throw Error("operation not verified");
      }
      if(mounted.current){setDialog("");setSelected(null);setForm({});setNotice((demo?"ДЕМО · ":"")+(act==="assign"?"Хүсэлтийг календарийн захиалгад шилжүүллээ.":"Хүсэлтийг цуцаллаа."));setRefresh(x=>x+1);}
    }catch(e){if(mounted.current)setFormError(uiError(e));}finally{busyRef.current=false;if(mounted.current)setBusy(false);}
  }
  const statusBadge=r=><span className={"ws-badge "+(requestStatusClass[r.status]||"")}>{requestStatus[r.status]||"Тодорхойгүй"}</span>;
  const detail=selected&&<div className="ws-detail" style={{padding:0}}>
    <div><strong>{selected.full_name}</strong> · {statusBadge(selected)}</div>
    <dl><dt>Утас</dt><dd>{selected.phone||"—"}</dd><dt>Имэйл</dt><dd>{selected.email||"—"}</dd><dt>Хүссэн үйлчилгээ</dt><dd>{selected.service_name||"—"}</dd><dt>Хэлбэр</dt><dd>{requestMode(selected)}</dd><dt>Хүссэн цаг (УБ)</dt><dd>{requestedTime(selected)}</dd>{selected.mode==="online"&&<><dt>Улс / хот</dt><dd>{selected.location||"—"}</dd><dt>Цагийн бүс</dt><dd>{selected.timezone||"—"}</dd><dt>Үйлчлүүлэгчийн цаг</dt><dd>{localRequestTime(selected)}</dd></>}</dl>
  </div>;
  return <section className="ws-shell"><div className="ws-panel ws-heading"><div><span className="ws-eyebrow">САЙН СОНСОГЧ · ВЕБ ХҮСЭЛТ {demo?"· ДЕМО":""}</span><h3>{title||"Вебээс ирсэн хүсэлт"}</h3><p>{subtitle||"Зөвлөлгөөний хүсэлтийг шалгаж, сул цагт хуваарилах"}</p></div><Btn onClick={()=>setRefresh(x=>x+1)} disabled={loading}><RefreshCw size={16}/>Сэргээх</Btn></div>
    {canAdmin&&<><div className="ws-panel" style={{paddingTop:15}}><div className="ws-metrics">{[["pending","Хүлээгдэж буй"],["converted","Цагт шилжсэн"],["cancelled","Цуцалсан"]].map(([s,l])=><div key={s}><span>{l}</span><strong>{loading?"—":count(s)}</strong></div>)}</div><p className="ws-footnote">Вебийн хүсэлт нь цаг баталгаажсан гэсэн үг биш. Сэтгэл зүйч, үйлчилгээ, хуваарийг сонгож баталгаажуулна. {demo?"Демо өгөгдөл ашиглаж байна.":""}</p></div>
    <div className="ws-panel"><div className="ws-filters"><label className="ws-search"><Search size={16}/><input placeholder="Нэр, утас, үйлчилгээ хайх..." value={query} onChange={e=>setQuery(e.target.value)}/></label><select aria-label="Веб хүсэлтийн төлөв" value={filter} onChange={e=>setFilter(e.target.value)}><option value="pending">Хүлээгдэж буй</option><option value="converted">Цагт шилжсэн</option><option value="cancelled">Цуцалсан</option><option value="all">Бүгд</option></select></div>
      {notice&&<div className="ws-notice" role="status">{notice}</div>}{error&&<div className="ws-error" role="alert"><AlertCircle size={16}/>{error}</div>}
      {loading?<div className="ws-empty"><Clock size={25}/>Мэдээлэл ачаалж байна...</div>:!error&&<><div className="ws-subheading"><strong>{rows.length} хүсэлт</strong>{data.requests.length>=200&&<span>Сүүлийн 200 хүсэлт</span>}</div><Table headers={["Үйлчлүүлэгч","Үйлчилгээ","Хэлбэр","Хүссэн цаг (УБ)","Төлөв","Үйлдэл"]} empty="Одоогоор веб хүсэлт алга" rows={rows.map(r=>({key:r.id,cells:[<button className="ws-link" onClick={()=>open(r,"detail")}>{r.full_name}</button>,r.service_name,requestMode(r),requestedTime(r),statusBadge(r),<div className="ws-actions"><Btn onClick={()=>open(r,"detail")}>Харах</Btn>{r.status==="pending"&&<><Btn kind="soft" onClick={()=>open(r,"assign")}>Цаг оноох</Btn><Btn kind="danger" onClick={()=>open(r,"cancel")}>Цуцлах</Btn></>}</div>]}))}/></>}
    </div></>}
    {!canAdmin&&<div className="ws-error" role="alert">Веб хүсэлтийн хэсгийг зөвхөн эрхтэй админ үзнэ.</div>}
    {dialog&&selected&&canAdmin&&<Dialog title={dialog==="assign"?"Веб хүсэлтийг цагт хуваарилах":dialog==="cancel"?"Хүсэлт цуцлах":"Веб хүсэлтийн дэлгэрэнгүй"} onClose={close}>
      {dialog==="detail"?<div className="ws-form">{detail}{selected.status==="converted"&&<p className="ws-notice">Календарийн захиалга үүссэн. «Цагийн календарь» хэсгээс харна уу.</p>}{selected.status==="pending"&&<div className="ws-form-actions"><Btn kind="primary" onClick={()=>open(selected,"assign")}>Цаг оноох</Btn><Btn kind="danger" onClick={()=>open(selected,"cancel")}>Цуцлах</Btn></div>}</div>:
      <form className="ws-form" onSubmit={e=>action(e,dialog)}>{detail}
        {dialog==="assign"?<>
          <Field label="Тохирох үйлчилгээ"><select required value={form.service_id||""} onChange={e=>switchService(e.target.value)}><option value="">Үйлчилгээ сонгох</option>{data.services.filter(s=>s.is_active).map(s=><option key={s.id} value={s.id}>{s.name} · {s.duration_minutes} мин</option>)}</select></Field>
          {form.service_id&&<Field label="Тухайн үйлчилгээг хийдэг сэтгэл зүйч"><select required value={form.psychologist_id||""} onChange={e=>setForm(f=>({...f,psychologist_id:e.target.value}))}><option value="">Сэтгэл зүйч сонгох</option>{requestPsychs(data,form.service_id).map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}</select></Field>}
          {form.service_id&&!requestPsychs(data,form.service_id).length&&<div className="ws-error" role="alert">Энэ үйлчилгээг хийх идэвхтэй мэргэжилтэн алга. «Сэтгэл зүйчид» хэсэгт үйлчилгээг эхэлж онооно уу.</div>}
          <div className="ws-form-grid"><Field label="Огноо (УБ)"><input required type="date" value={form.date||""} onChange={e=>setForm(f=>({...f,date:e.target.value}))}/></Field><Field label="Эхлэх цаг (УБ)"><input required type="time" value={form.time||""} onChange={e=>setForm(f=>({...f,time:e.target.value}))}/></Field></div>
          {selected.mode==="online"&&validRequestDate(form.date,form.time)&&<div className="ws-footnote">Үйлчлүүлэгчийн орон нутгийн цаг: {localRequestTime({...selected,requested_start_at:localISO(form.date,form.time)})}</div>}
          <Field label="Захиалгын төлөв"><select required value={form.status||"pending"} onChange={e=>setForm(f=>({...f,status:e.target.value}))}><option value="pending">Хүлээгдэж буй · 2 цагийн түр барилт</option><option value="confirmed">Баталгаажсан · үйлчлүүлэгчтэй тохирсон</option></select></Field>
          <p className="ws-footnote">Сул цаг, ажлын хуваарь, давхардал болон үйлчилгээний тохиргоог сервер шалгаж байж захиалга үүсгэнэ. Цаг өөрчлөх бол үйлчлүүлэгчтэй тохиролцоно уу. Веб хүсэлт өөрөө баталгаажсан захиалга биш.</p>
        </>:<p>Энэ веб хүсэлтийг цуцлах уу? Цагийн захиалгад шилжүүлэхгүй.</p>}
        {formError&&<div className="ws-error" role="alert">{formError}</div>}
        <div className="ws-form-actions"><Btn disabled={busy} onClick={close}>Буцах</Btn><button type="submit" className={"ws-btn "+(dialog==="cancel"?"danger":"primary")} disabled={busy||(dialog==="assign"&&(!form.service_id||!form.psychologist_id))}>{busy?"Шалгаж байна...":dialog==="assign"?"Захиалга үүсгэх":"Хүсэлт цуцлах"}</button></div>
      </form>}
    </Dialog>}
  </section>;
}
export function WorkspacePage(props){return props.page==="website_requests"?<WebsiteRequestsPage {...props}/>:<CoreWorkspacePage {...props}/>;}

function CoreWorkspacePage({page,title,subtitle,demo=false,supabase,profile,demoBookings=[],setDemoBookings}) {
  const [data,setData]=useState(emptyData),[refresh,setRefresh]=useState(0),[error,setError]=useState(""),[notice,setNotice]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [query,setQuery]=useState(""),[filterPsych,setFilterPsych]=useState("all"),[filterStatus,setFilterStatus]=useState("all"),[date,setDate]=useState(today),[view,setView]=useState("week");
  const [from,setFrom]=useState(()=>today().slice(0,7)+"-01"),[until,setUntil]=useState(today);
  const [modal,setModal]=useState(null),[form,setForm]=useState({}),[formError,setFormError]=useState("");
  const canAdmin=demo||["super_admin","admin"].includes(profile?.role);
  useEffect(()=>{setQuery("");setFilterPsych("all");setFilterStatus("all");setNotice("");setModal(null);},[page]);
  useEffect(()=>{let active=true;setLoading(true);setError("");
    if(demo){
      const bookings=demoBookings.map((b,i)=>({...b,psychologist_id:b.psychologist_id||demoStaff.find(p=>p.display_name===psychName(b))?.id||"demo-p"+(i%2+1),service_id:b.service_id||demoServices.find(s=>s.name===serviceName(b))?.id||"demo-s1",client_id:b.client_id||"demo-client-"+i,mode:b.mode||"onsite",end_at:b.end_at||new Date(new Date(b.start_at).getTime()+60*60000).toISOString()}));
      const seedClients=bookings.map(b=>({id:b.client_id,full_name:bookingName(b),phone:"—",email:"—",created_at:b.start_at}));
      setData({...demoState,bookings,clients:[...demoState.clients,...seedClients.filter(c=>!demoState.clients.some(x=>x.id===c.id))]});setLoading(false);return;
    }
    if(!supabase){setError("Хамгаалалттай өгөгдлийн сан хараахан тохируулагдаагүй байна.");setLoading(false);return;}
    const select={
      bookings:"*,clients(id,full_name,phone,email),services(id,name,duration_minutes,price),psychologists(id,display_name)",
      psychologists:"*",services:"*",clients:"id,full_name,phone,email,created_at",working_hours:"*",availability_exceptions:"*",psychologist_services:"*",notification_jobs:"id,recipient,type,status,scheduled_at,sent_at"
    };
    const needed=page==="calendar"||page==="bookings"?["bookings","psychologists","services","clients","working_hours","availability_exceptions","psychologist_services"]:page==="psychologists"?["psychologists","working_hours","availability_exceptions","psychologist_services","services"]:page==="clients"?["clients","bookings"]:page==="statistics"?["bookings","psychologists","services"]:page==="notifications"?["notification_jobs"]:page==="settings"?["services"]:[];
    async function load(){
      try{
        const result=await Promise.all(needed.map(async table=>{
          let q=supabase.from(table).select(select[table]);
          if(table==="bookings"){
            if(page==="calendar"){const ds=daysOf(date,view);q=q.gte("start_at",localISO(addDays(ds[0],-1),"00:00")).lt("start_at",localISO(addDays(ds.at(-1),2),"00:00"));}
            else if(page==="statistics")q=q.gte("start_at",localISO(from,"00:00")).lt("start_at",localISO(addDays(until,1),"00:00"));
            q=q.order("start_at",{ascending:page==="calendar"});
          }else if(table==="notification_jobs")q=q.order("scheduled_at",{ascending:false});
          q=q.limit(1000);
          const {data:rows,error:err}=await q;
          if(err)throw err;
          return [table,rows||[]];
        }));
        
        if(active){setData({...emptyData(),...Object.fromEntries(result)});if(result.some(([,r])=>r.length===1000))setNotice("1000 хүртэлх мөр харуулж байна. Тайлангийн хугацааг нарийвчилна уу.");}
      }catch(e){if(active){setData(emptyData());setError("Өгөгдөл татах боломжгүй. Эрх болон серверийн тохиргоог шалгана уу.");}}finally{if(active)setLoading(false);}
    }
    load();return()=>{active=false;};
  },[page,demo,supabase,demoBookings,refresh,date,view,from,until]);

  const applyDemo = (action,p) => {
    const bks=data.bookings;
    if(action.startsWith("booking_")){
      const act=action.slice(8), existing=bks.find(x=>x.id===p.id);
      if(act==="create"||act==="reschedule"){
        const psych=data.psychologists.find(x=>x.id===p.psychologist_id),service=data.services.find(x=>x.id===p.service_id);
        const start=p.start_at,end=new Date(new Date(start).getTime()+Number(service.duration_minutes)*60000).toISOString();
        if(!psych?.is_available||!service?.is_active)throw Error("not available");
        const dk=dateKey(start), wk=weekday(dk), sh=timeKey(start),eh=timeKey(end);
        if(!data.working_hours.some(h=>h.psychologist_id===psych.id&&h.weekday===wk&&h.is_active&&sh>=h.start_time.slice(0,5)&&eh<=h.end_time.slice(0,5)&&dateKey(end)===dk))throw Error("working hours");
        if(data.availability_exceptions.some(x=>x.psychologist_id===psych.id&&overlap(x.start_at,x.end_at,start,end)))throw Error("blocked time");
        if(data.psychologist_services.length&&!data.psychologist_services.some(x=>x.psychologist_id===psych.id&&x.service_id===service.id))throw Error("not available");
        if(bks.some(x=>x.id!==p.id&&x.psychologist_id===psych.id&&openStatus(x.status)&&overlap(x.start_at,x.end_at,start,end)))throw Error("conflict");
        let client=data.clients.find(x=>x.id===p.client_id);
        if(!client){client={id:id(),full_name:p.full_name,phone:p.phone||"—",email:p.email||"",created_at:new Date().toISOString()};demoState.clients=[...demoState.clients,client];}
        const record={...existing,id:p.id||id(),client_id:client.id,clients:client,psychologist_id:psych.id,psychologists:psych,service_id:service.id,services:service,start_at:start,end_at:end,status:existing?.status||(p.status||"pending"),mode:p.mode||"onsite",timezone:p.timezone||zone,location:p.location||"",source:"admin"};
        setDemoBookings?.(existing?bks.map(x=>x.id===record.id?record:x):[...bks,record]);
      }else if(existing){const next={confirm:"confirmed",cancel:"cancelled",complete:"completed"}[act];if(!next)throw Error("unknown");setDemoBookings?.(bks.map(x=>x.id===p.id?{...x,status:next}:x));demoState.notification_jobs=[{id:id(),type:next==="confirmed"?"booking_confirmed":"booking_cancelled",status:"queued",recipient:"Демо мэдэгдэл",scheduled_at:new Date().toISOString()},...demoState.notification_jobs];}
      else throw Error("missing record");
    }else if(action.startsWith("psychologist_")){
      const act=action.slice(13);
      if(act==="save"){const record={id:p.id||id(),display_name:p.display_name,specialties:p.specialties,email:p.email,bio:p.bio,photo_url:p.photo_url,is_available:p.is_available!==false};demoState.psychologists=p.id?demoState.psychologists.map(x=>x.id===p.id?{...x,...record}:x):[...demoState.psychologists,record];if(!p.id)demoState.working_hours=[...demoState.working_hours,...defaultHours().map(h=>({...h,id:id(),psychologist_id:record.id}))];}
      else if(act==="set_hours")demoState.working_hours=[...demoState.working_hours.filter(x=>x.psychologist_id!==p.id),...p.hours.map(h=>({...h,id:id(),psychologist_id:p.id}))];
      else if(act==="add_exception")demoState.availability_exceptions=[...demoState.availability_exceptions,{id:id(),psychologist_id:p.id,start_at:p.start_at,end_at:p.end_at,reason:p.reason}];
      else if(act==="remove_exception")demoState.availability_exceptions=demoState.availability_exceptions.filter(x=>x.id!==p.exception_id);
      else if(act==="set_services")demoState.psychologist_services=[...demoState.psychologist_services.filter(x=>x.psychologist_id!==p.id),...p.service_ids.map(v=>({psychologist_id:p.id,service_id:v}))];
      else demoState.psychologists=demoState.psychologists.map(x=>x.id===p.id?{...x,is_available:act==="enable"}:x);
    }else if(action==="client_save"){const c={...p,id:p.id||id(),created_at:new Date().toISOString()};demoState.clients=[...demoState.clients.filter(x=>x.id!==c.id),c];setDemoBookings?.(bks.map(x=>x.client_id===c.id?{...x,clients:c}:x));}
    else if(action==="service_save"){const s={...p,id:p.id||id()};demoState.services=[...demoState.services.filter(x=>x.id!==s.id),s];}
    else if(action==="staff_add"){demoState.staff=[...demoState.staff.filter(x=>x.email!==p.email),{...p,is_active:true}];}
    else if(action==="staff_disable"||action==="staff_enable"){demoState.staff=demoState.staff.map(x=>x.email===p.email?{...x,is_active:action==="staff_enable"}:x);}
    else if(action==="notification_retry"){demoState.notification_jobs=demoState.notification_jobs.map(x=>x.id===p.id?{...x,status:"queued"}:x);}
    else throw Error("unknown");
  };
  async function mutate(action,p,close=true){
    if(busy)return;setBusy(true);setFormError("");setNotice("");
    try{
      if(demo)applyDemo(action,p);
      else{
        if(!supabase)throw Error("auth");
        let result;
        if(action.startsWith("booking_"))result=await supabase.rpc("booking_manage",{p_action:action.slice(8),p_payload:p});
        else if(action.startsWith("psychologist_"))result=await supabase.rpc("psychologist_manage",{p_action:action.slice(13),p_payload:p});
        else if(action.startsWith("staff_"))result=await supabase.rpc("staff_access_manage",{p_action:action.slice(6),p_email:p.email,p_full_name:p.full_name||"",p_role:p.role||"psychologist"});
        else result=await supabase.rpc("workspace_record_manage",{p_action:action,p_payload:p});
        if(result.error)throw result.error;
      }
      if(close)setModal(null);setNotice(demo?"Демо өөрчлөлт хадгалагдлаа. Бодит өгөгдөлд нөлөөлөхгүй.":"Өөрчлөлт серверт амжилттай хадгалагдлаа.");setRefresh(x=>x+1);
    }catch(e){setFormError(uiError(e));if(!modal)setNotice(uiError(e));}finally{setBusy(false);}
  }
  const filtered = data.bookings.filter(b=>(filterPsych==="all"||b.psychologist_id===filterPsych)&&(filterStatus==="all"||b.status===filterStatus)&&(!query||[bookingName(b),serviceName(b),psychName(b)].join(" ").toLowerCase().includes(query.toLowerCase())));
  const visible=filtered.filter(b=>page!=="statistics"||bookingDate(b)>=from&&bookingDate(b)<=until);
  const psychs=data.psychologists.filter(p=>[p.display_name,(p.specialties||[]).join(" ")].join(" ").toLowerCase().includes(query.toLowerCase()));
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  const open=(type,values={})=>{setFormError("");setForm(values);setModal(type);};
  const bookingEdit=(b=null,day=date,at="09:00",selectedPsych=null,selectedService=null)=>open("booking",b?{...b,date:bookingDate(b),time:timeKey(b.start_at),full_name:bookingName(b),phone:b.clients?.phone||"",email:b.clients?.email||"",mode:b.mode||"onsite",timezone:b.timezone||zone,location:b.location||""}:{date:day,time:at,psychologist_id:selectedPsych||(filterPsych!=="all"?filterPsych:data.psychologists.find(x=>x.is_available)?.id||""),service_id:selectedService||data.services.find(x=>x.is_active)?.id||"",client_id:"",full_name:"",phone:"",email:"",status:"pending",mode:"onsite",timezone:zone,location:""});
  const showActions=b=>canAdmin&&openStatus(b.status)&&<div className="ws-actions"><Btn onClick={()=>bookingEdit(b)}><Edit3 size={14}/>Засах</Btn>{b.status==="pending"?<Btn kind="soft" onClick={()=>open("status",{id:b.id,act:"confirm",name:bookingName(b)})}>Батлах</Btn>:<Btn kind="soft" onClick={()=>open("status",{id:b.id,act:"complete",name:bookingName(b)})}>Дуусгах</Btn>}<Btn kind="danger" onClick={()=>open("status",{id:b.id,act:"cancel",name:bookingName(b)})}>Цуцлах</Btn></div>;
  const filterBar=<div className="ws-filters"><label className="ws-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Нэр, үйлчилгээ хайх..."/></label><select aria-label="Сэтгэл зүйчээр шүүх" value={filterPsych} onChange={e=>setFilterPsych(e.target.value)}><option value="all">Бүх сэтгэл зүйч</option>{data.psychologists.map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}</select><select aria-label="Төлөвөөр шүүх" value={filterStatus} onChange={e=>setFilterStatus(e.target.value)}><option value="all">Бүх төлөв</option>{["pending","confirmed","completed","cancelled","expired"].map(s=><option key={s} value={s}>{status[s]}</option>)}</select></div>;
  const exportBooking=()=>exportCsv("namuun-"+page+"-"+today(),["Огноо (УБ)","Цаг","Үйлчилгээ","Сэтгэл зүйч","Төлөв","Хэлбэр"],visible.map(b=>[bookingDate(b),timeKey(b.start_at),serviceName(b),psychName(b),status[b.status]||b.status,b.mode==="online"?"Онлайн":"Биечлэн"]));
  function submit(e){e.preventDefault();const p={...form};
    if(modal==="booking"){if(!p.psychologist_id||!p.service_id||!p.date||!p.time||(!p.client_id&&(!p.full_name?.trim()||!p.phone?.trim()))){setFormError("Шаардлагатай талбаруудыг бөглөнө үү.");return;}if(p.mode==="online"&&(!p.email||!p.location||!p.timezone)){setFormError("Онлайн уулзалтад имэйл, улс/хот, цагийн бүс шаардлагатай.");return;}p.start_at=localISO(p.date,p.time);mutate("booking_"+(p.id?"reschedule":"create"),{id:p.id,psychologist_id:p.psychologist_id,service_id:p.service_id,start_at:p.start_at,status:p.status,client_id:p.client_id||undefined,full_name:p.full_name,phone:p.phone,email:p.email,mode:p.mode,timezone:p.timezone,location:p.location});}
    else if(modal==="status")mutate("booking_"+p.act,{id:p.id});
    else if(modal==="psychologist")mutate("psychologist_save",{...p,specialties:String(p.specialties||"").split(",").map(s=>s.trim()).filter(Boolean)});
    else if(modal==="hours"){if(p.hours.some(h=>h.is_active&&(!h.start_time||!h.end_time||h.start_time.slice(0,5)>=h.end_time.slice(0,5)))||p.hours.some((h,i)=>h.is_active&&p.hours.some((x,j)=>i!==j&&x.is_active&&h.weekday===x.weekday&&h.start_time.slice(0,5)<x.end_time.slice(0,5)&&x.start_time.slice(0,5)<h.end_time.slice(0,5)))){setFormError("Ажлын цагийн интервал давхцахгүй, дуусах цаг эхлэх цагаас хойш байх ёстой.");return;}mutate("psychologist_set_hours",{id:p.id,hours:p.hours.filter(h=>h.is_active).map(h=>({weekday:h.weekday,start_time:h.start_time.slice(0,5),end_time:h.end_time.slice(0,5),is_active:true}))});}
    else if(modal==="exception"){if(!p.date||!p.start||!p.end||p.start>=p.end){setFormError("Эхлэх, дуусах цагийг зөв сонгоно уу.");return;}mutate("psychologist_add_exception",{id:p.id,start_at:localISO(p.date,p.start),end_at:localISO(p.date,p.end),reason:p.reason||"Завсарлага"});}
    else if(modal==="services")mutate("psychologist_set_services",{id:p.id,service_ids:p.service_ids});
    else if(modal==="staff")mutate("staff_add",p);
    else if(modal==="client")mutate("client_save",p);
    else if(modal==="service")mutate("service_save",{...p,price:Number(p.price),duration_minutes:Number(p.duration_minutes)});
    else if(modal==="confirmMutation")mutate(p.action,p.payload);
  }
  const simpleConfirm=(action,payload,title)=>open("confirmMutation",{action,payload,title});
  const cardLabel=(b)=> <><strong>{timeKey(b.start_at)} · {bookingName(b)}</strong><span>{serviceName(b)}</span><small>{psychName(b)}</small></>;
  return <section className="ws-shell">
    <div className="ws-panel ws-heading"><div><span className="ws-eyebrow">САЙН СОНСОГЧ · УДИРДЛАГА · {demo?"ДЕМО":"ХАМГААЛАЛТТАЙ"}</span><h3>{title}</h3><p>{subtitle}</p></div><div className="ws-actions">{["calendar","bookings"].includes(page)&&canAdmin&&<Btn kind="primary" onClick={()=>bookingEdit()}><Plus size={17}/>Цаг нэмэх</Btn>}{page==="psychologists"&&canAdmin&&<Btn kind="primary" onClick={()=>open("psychologist",{display_name:"",specialties:"",email:"",bio:"",photo_url:"",is_available:true})}><Plus size={17}/>Сэтгэл зүйч нэмэх</Btn>}{page==="clients"&&canAdmin&&<Btn kind="primary" onClick={()=>open("client",{full_name:"",phone:"",email:""})}><Plus size={17}/>Бүртгэл нэмэх</Btn>}<Btn onClick={()=>setRefresh(x=>x+1)} title="Мэдээлэл сэргээх"><RefreshCw size={16}/></Btn></div></div>
    {notice&&<div className="ws-notice" role="status">{notice}</div>}
    {error&&<div className="ws-error" role="alert"><AlertCircle size={17}/>{error}</div>}
    {loading?<div className="ws-panel ws-empty"><Clock size={24}/><strong>Мэдээлэл ачаалж байна...</strong></div>:!error&&<>
      {page==="calendar"&&<div className="ws-panel">{filterBar}<div className="ws-cal-controls"><div className="ws-segment">{[["day","Өдөр"],["week","7 хоног"],["month","Сар"]].map(([v,l])=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{l}</button>)}</div><div className="ws-date-nav"><Btn onClick={()=>setDate(dateJump(date,-1,view))} title="Өмнөх"><ChevronLeft size={17}/></Btn><strong>{view==="month"?monthName(date):view==="week"?labelDate(mon(date))+" – "+labelDate(addDays(mon(date),6)):labelDate(date)}</strong><Btn onClick={()=>setDate(dateJump(date,1,view))} title="Дараагийн"><ChevronRight size={17}/></Btn><Btn onClick={()=>setDate(today())}>Өнөөдөр</Btn></div><input aria-label="Календарын огноо" type="date" value={date} onChange={e=>e.target.value&&setDate(e.target.value)}/></div><div className="ws-cal-meta"><span>Улаанбаатарын цаг (UTC+8)</span><span><i className="dot confirmed"/> Баталгаажсан <i className="dot pending"/> Хүлээгдэж буй <i className="dot blocked"/> Чөлөө / завсарлага</span></div>
        <div className={"ws-cal ws-cal-"+view}>
          {view!=="day"&&weekdays.map(w=><div className="ws-day-heading" key={w}>{w}</div>)}
          {daysOf(date,view).map(d=>{const entries=filtered.filter(b=>bookingDate(b)===d).sort((a,b)=>a.start_at.localeCompare(b.start_at));const exceptions=data.availability_exceptions.filter(x=>dateKey(x.start_at)<=d&&dateKey(x.end_at)>=d&&(filterPsych==="all"||filterPsych===x.psychologist_id));return <div className={"ws-day "+(d===today()?"is-today ":"")+(d.slice(0,7)!==date.slice(0,7)&&view==="month"?"out-month":"")} key={d}><div className="ws-day-title"><span>{view!=="month"?weekdays[(weekday(d)+6)%7]+" ":""}{Number(d.slice(-2))}</span>{canAdmin&&<button title="Энэ өдөр цаг нэмэх" onClick={()=>bookingEdit(null,d)}><Plus size={15}/></button>}</div>{exceptions.map(x=><div className="ws-event ws-blocked" key={x.id}><strong>{timeKey(x.start_at)}–{timeKey(x.end_at)}</strong><span>{x.reason||"Завсарлага"}</span></div>)}{entries.map(b=><button type="button" className={"ws-event event-"+b.status} key={b.id} onClick={()=>open("detail",{...b})}>{cardLabel(b)}</button>)}{view==="day"&&!entries.length&&!exceptions.length&&<div className="ws-empty">Энэ өдөр уулзалт бүртгэгдээгүй байна.</div>}</div>})}
        </div>{view==="day"&&<div className="ws-slots"><h4>Боломжит сул цаг</h4><p className="ws-footnote">30 минутын алхмаар, оноосон эхний үйлчилгээний үргэлжлэх хугацаагаар тооцсон.</p>{availableSlots(data,date,filterPsych).map(({p,service,slots})=><div className="ws-slot-group" key={p.id}><div><strong>{p.display_name}</strong><small>{service.name} · {service.duration_minutes} мин</small></div><div className="ws-slot-buttons">{slots.length?slots.map(t=><button type="button" key={t} disabled={!canAdmin} onClick={()=>bookingEdit(null,date,t,p.id,service.id)}>{t}</button>):<span>Сул цаг алга</span>}</div></div>)}{!availableSlots(data,date,filterPsych).length&&<p className="ws-footnote">Ажлын цаг болон үйлчилгээний тохиргоо шаардлагатай.</p>}</div>}</div>}
      {page==="bookings"&&<div className="ws-panel">{filterBar}<div className="ws-subheading"><strong>{filtered.length} захиалга</strong><Btn onClick={exportBooking}><Download size={15}/>CSV</Btn></div><Table headers={["Огноо / цаг","Үйлчлүүлэгч","Үйлчилгээ","Сэтгэл зүйч","Төлөв","Үйлдэл"]} rows={filtered.map(b=>({key:b.id,cells:[<><strong>{bookingDate(b)}</strong><small>{timeKey(b.start_at)}–{timeKey(b.end_at)}</small></>,<button className="ws-link" onClick={()=>open("detail",b)}>{bookingName(b)}</button>,serviceName(b),psychName(b),<Badge value={b.status}/>,showActions(b)||<Btn onClick={()=>open("detail",b)}>Харах</Btn>]}))}/></div>}
      {page==="psychologists"&&<div className="ws-panel"><div className="ws-filters"><label className="ws-search"><Search size={16}/><input placeholder="Нэр, чиглэл хайх..." value={query} onChange={e=>setQuery(e.target.value)}/></label></div><div className="ws-staff-grid">{psychs.map(p=>{const hours=data.working_hours.filter(h=>h.psychologist_id===p.id&&h.is_active);const exc=data.availability_exceptions.filter(x=>x.psychologist_id===p.id);const ss=data.psychologist_services.filter(x=>x.psychologist_id===p.id).map(x=>data.services.find(s=>s.id===x.service_id)?.name).filter(Boolean);return <article className="ws-staff" key={p.id}><div className="ws-staff-top"><div className="ws-avatar">{p.display_name?.slice(0,1)||"N"}</div><div><h4>{p.display_name}</h4><p>{(p.specialties||[]).join(" · ")||"Чиглэл нэмээгүй"}</p></div><span className={"ws-badge "+(p.is_available?"ws-confirmed":"ws-cancelled")}>{p.is_available?"Идэвхтэй":"Идэвхгүй"}</span></div><div className="ws-staff-info"><span><Clock size={15}/>{hours.length} ажлын цагийн мөр</span><span><CalendarDays size={15}/>{exc.length} чөлөө</span></div><p className="ws-services">{ss.join(" · ")||"Үйлчилгээ тохируулаагүй"}</p>{canAdmin&&<div className="ws-actions"><Btn onClick={()=>open("psychologist",{...p,specialties:(p.specialties||[]).join(", ")})}>Засах</Btn><Btn onClick={()=>open("hours",{id:p.id,hours:Array.from({length:7},(_,i)=>{const day=(i+1)%7;const hs=hours.filter(x=>x.weekday===day);return hs.length?hs.map(h=>({...h})):[{weekday:day,start_time:"09:00",end_time:"18:00",is_active:false}];}).flat()})}>Ажлын цаг</Btn><Btn onClick={()=>open("services",{id:p.id,service_ids:data.psychologist_services.filter(x=>x.psychologist_id===p.id).map(x=>x.service_id)})}>Үйлчилгээ</Btn><Btn onClick={()=>open("exception",{id:p.id,date:today(),start:"12:00",end:"13:00",reason:"Завсарлага"})}>Чөлөө нэмэх</Btn><Btn kind={p.is_available?"danger":"soft"} onClick={()=>simpleConfirm("psychologist_"+(p.is_available?"disable":"enable"),{id:p.id},p.is_available?"Идэвхгүй болгох":"Идэвхжүүлэх")}>{p.is_available?"Идэвхгүй":"Идэвхжүүлэх"}</Btn></div>}{exc.length>0&&<details className="ws-exceptions"><summary>Чөлөөний хуваарь</summary>{exc.map(x=><div key={x.id}><span>{bookingDate(x)} {timeKey(x.start_at)}–{timeKey(x.end_at)} {x.reason}</span>{canAdmin&&<Btn kind="danger" onClick={()=>simpleConfirm("psychologist_remove_exception",{id:p.id,exception_id:x.id},"Чөлөө арилгах")}>Арилгах</Btn>}</div>)}</details>}</article>})}{!psychs.length&&<div className="ws-empty">Сэтгэл зүйчийн бүртгэл алга.</div>}</div></div>}
      {page==="clients"&&<div className="ws-panel"><div className="ws-filters"><label className="ws-search"><Search size={16}/><input placeholder="Үйлчлүүлэгч хайх..." value={query} onChange={e=>setQuery(e.target.value)}/></label></div><Table headers={["Нэр","Утас","Имэйл","Уулзалт","Үйлдэл"]} rows={data.clients.filter(c=>[c.full_name,c.phone,c.email].join(" ").toLowerCase().includes(query.toLowerCase())).map(c=>({key:c.id,cells:[c.full_name,c.phone||"—",c.email||"—",data.bookings.filter(b=>b.client_id===c.id).length,<div className="ws-actions"><Btn onClick={()=>open("clientHistory",c)}>Түүх</Btn>{canAdmin&&<Btn onClick={()=>open("client",c)}>Засах</Btn>}</div>]}))}/></div>}
      {page==="statistics"&&<><div className="ws-panel">{filterBar}<div className="ws-filters"><Field label="Эхлэх огноо"><input type="date" value={from} max={until} onChange={e=>e.target.value&&setFrom(e.target.value)}/></Field><Field label="Дуусах огноо"><input type="date" min={from} value={until} onChange={e=>e.target.value&&setUntil(e.target.value)}/></Field><Btn onClick={()=>{setFrom(today().slice(0,7)+"-01");setUntil(today())}}>Энэ сар</Btn><Btn onClick={exportBooking}><Download size={15}/>CSV татах</Btn><Btn onClick={()=>window.print()}><Printer size={15}/>PDF / Хэвлэх</Btn></div><div className="ws-metrics">{[["Нийт уулзалт",visible.length],["Баталгаажсан",visible.filter(b=>b.status==="confirmed").length],["Дууссан",visible.filter(b=>b.status==="completed").length],["Цуцалсан",visible.filter(b=>b.status==="cancelled").length],["Тооцоолсон үйлчилгээний дүн",money(visible.filter(b=>b.status==="completed").reduce((n,b)=>n+Number(b.services?.price||0),0))]].map(([l,v])=><div key={l}><span>{l}</span><strong>{v}</strong></div>)}</div><p className="ws-footnote">Тооцоолсон дүн нь дууссан уулзалт × үйлчилгээний үнэ бөгөөд төлбөр орсон баталгаа биш.</p></div><div className="ws-panel"><h3>Сэтгэл зүйчдийн ачаалал</h3><div className="ws-chart">{data.psychologists.map(p=>{let n=visible.filter(b=>b.psychologist_id===p.id).length;return <div key={p.id}><span>{p.display_name}</span><div><i style={{width:Math.max(0,n/Math.max(1,visible.length)*100)+"%"}}/></div><strong>{n}</strong></div>})}</div><Table headers={["Огноо","Үйлчилгээ","Сэтгэл зүйч","Төлөв"]} rows={visible.map(b=>({key:b.id,cells:[bookingDate(b),serviceName(b),psychName(b),<Badge value={b.status}/>]}))}/></div></>}
      {page==="notifications"&&<div className="ws-panel"><div className="ws-subheading"><strong>Мэдэгдлийн дараалал</strong><span>Дэлгэцээс илгээсэн төлөвийг л хянадаг</span></div><Table headers={["Төрөл","Хүлээн авагч","Төлөв","Товлосон цаг","Илгээсэн цаг","Үйлдэл"]} rows={data.notification_jobs.map(n=>({key:n.id,cells:[typeLabel[n.type]||n.type,n.recipient,<Badge value={n.status}/>,n.scheduled_at?bookingDate({start_at:n.scheduled_at})+" "+timeKey(n.scheduled_at):"—",n.sent_at?dateKey(n.sent_at)+" "+timeKey(n.sent_at):"—",canAdmin&&n.status==="failed"?<Btn onClick={()=>simpleConfirm("notification_retry",{id:n.id},"Дахин дараалалд оруулах")}>Дахин оролдох</Btn>:"—"]}))}/><p className="ws-footnote">Дараалалд орсон мэдэгдэл нь хүрсэн гэсэн үг биш. Серверийн илгээх үйлчилгээ амжилттай болсны дараа «Илгээсэн» төлөв гарна.</p></div>}
      {page==="settings"&&<div className="ws-panel"><div className="ws-subheading"><strong>Үйлчилгээ ба үнэ</strong>{canAdmin&&<Btn kind="primary" onClick={()=>open("service",{name:"",duration_minutes:60,price:0,is_active:true,description:""})}><Plus size={15}/>Үйлчилгээ нэмэх</Btn>}</div><Table headers={["Үйлчилгээ","Үргэлжлэх хугацаа","Үнэ","Төлөв","Үйлдэл"]} rows={data.services.map(s=>({key:s.id,cells:[s.name,s.duration_minutes+" минут",money(s.price),s.is_active?"Идэвхтэй":"Идэвхгүй",canAdmin?<Btn onClick={()=>open("service",s)}>Засах</Btn>:"—"]}))}/></div>}
    </>}
    {modal&&<Dialog onClose={()=>!busy&&setModal(null)} title={{booking:form.id?"Цаг өөрчлөх":"Шинэ цаг бүртгэх",detail:"Захиалгын дэлгэрэнгүй",status:actionLabel[form.act],psychologist:form.id?"Сэтгэл зүйч засах":"Сэтгэл зүйч нэмэх",hours:"Долоо хоногийн үндсэн цаг",exception:"Чөлөө / завсарлага нэмэх",services:"Үйлчилгээ оноох",client:"Үйлчлүүлэгчийн бүртгэл",clientHistory:"Уулзалтын түүх",service:"Үйлчилгээний мэдээлэл",staff:"Ажилтны эрх олгох",confirmMutation:form.title}[modal]||"Бүртгэл"}>
      {modal==="detail"?<div className="ws-detail"><Badge value={form.status}/><h3>{bookingName(form)}</h3><p>{serviceName(form)}</p><dl><dt>Сэтгэл зүйч</dt><dd>{psychName(form)}</dd><dt>Огноо / цаг (УБ)</dt><dd>{bookingDate(form)} {timeKey(form.start_at)}–{timeKey(form.end_at)}</dd><dt>Хэлбэр</dt><dd>{form.mode==="online"?"Онлайн":"Биечлэн"}</dd>{form.mode==="online"&&<><dt>Цагийн бүс</dt><dd>{form.timezone||zone}</dd><dt>Байршил</dt><dd>{form.location||"—"}</dd></>}</dl>{showActions(form)}</div>:modal==="clientHistory"?<div className="ws-detail"><h3>{form.full_name}</h3><Table headers={["Огноо","Үйлчилгээ","Төлөв"]} rows={data.bookings.filter(b=>b.client_id===form.id).map(b=>({key:b.id,cells:[bookingDate(b),serviceName(b),<Badge value={b.status}/>] }))}/></div>:<form onSubmit={submit} className="ws-form">
      {modal==="booking"&&<><div className="ws-form-grid"><Field label="Огноо (УБ)"><input required type="date" value={form.date||""} onChange={e=>set("date",e.target.value)}/></Field><Field label="Эхлэх цаг (УБ)"><input required type="time" value={form.time||""} onChange={e=>set("time",e.target.value)}/></Field></div><Field label="Сэтгэл зүйч"><select required value={form.psychologist_id||""} onChange={e=>set("psychologist_id",e.target.value)}><option value="">Сонгох</option>{data.psychologists.filter(x=>x.is_available).map(x=><option key={x.id} value={x.id}>{x.display_name}</option>)}</select></Field><Field label="Үйлчилгээ"><select required value={form.service_id||""} onChange={e=>set("service_id",e.target.value)}><option value="">Сонгох</option>{data.services.filter(x=>x.is_active).map(x=><option key={x.id} value={x.id}>{x.name} · {x.duration_minutes} мин</option>)}</select></Field><Field label="Үйлчлүүлэгч"><select value={form.client_id||""} onChange={e=>{const c=data.clients.find(x=>x.id===e.target.value);setForm(o=>({...o,client_id:e.target.value,full_name:c?.full_name||"",phone:c?.phone||"",email:c?.email||""}));}}><option value="">Шинэ үйлчлүүлэгч</option>{data.clients.map(x=><option key={x.id} value={x.id}>{x.full_name}</option>)}</select></Field>{!form.client_id&&<><Field label="Нэр"><input required value={form.full_name||""} onChange={e=>set("full_name",e.target.value)}/></Field><Field label="Утас"><input required type="tel" value={form.phone||""} onChange={e=>set("phone",e.target.value)}/></Field></>}<Field label="Уулзалтын хэлбэр"><select value={form.mode||"onsite"} onChange={e=>set("mode",e.target.value)}><option value="onsite">Биечлэн</option><option value="online">Онлайн</option></select></Field>{form.mode==="online"&&<><Field label="Имэйл"><input required type="email" value={form.email||""} onChange={e=>set("email",e.target.value)}/></Field><Field label="Улс, хот"><input required value={form.location||""} onChange={e=>set("location",e.target.value)}/></Field><Field label="Цагийн бүс"><select value={form.timezone||zone} onChange={e=>set("timezone",e.target.value)}>{[...new Set([zone,Intl.DateTimeFormat().resolvedOptions().timeZone,...(Intl.supportedValuesOf?.("timeZone")||[])])].map(z=><option key={z}>{z}</option>)}</select></Field><p className="ws-footnote">{form.date&&form.time?new Intl.DateTimeFormat("mn-MN",{timeZone:form.timezone||zone,dateStyle:"medium",timeStyle:"short"}).format(new Date(localISO(form.date,form.time))):""} · Үйлчлүүлэгчийн орон нутгийн цаг</p></>}{!form.id&&<Field label="Анхны төлөв"><select value={form.status||"pending"} onChange={e=>set("status",e.target.value)}><option value="pending">Хүлээгдэж буй</option><option value="confirmed">Баталгаажсан</option></select></Field>}<p className="ws-footnote">Сонгосон хугацаа, ажлын цаг болон давхардлыг хадгалах үед шалгана.</p></>}
      {modal==="status"&&<p>«{form.name}» уулзалтыг {actionLabel[form.act]?.toLowerCase()} үйлдлийг баталгаажуулах уу?</p>}
      {modal==="psychologist"&&<><Field label="Нэр"><input required value={form.display_name||""} onChange={e=>set("display_name",e.target.value)}/></Field><Field label="Мэргэшлийн чиглэл (таслалаар тусгаарлах)"><input value={form.specialties||""} onChange={e=>set("specialties",e.target.value)}/></Field><Field label="Имэйл"><input type="email" value={form.email||""} onChange={e=>set("email",e.target.value)}/></Field><Field label="Зургийн HTTPS холбоос"><input type="url" value={form.photo_url||""} onChange={e=>set("photo_url",e.target.value)}/></Field><Field label="Танилцуулга"><textarea rows={3} value={form.bio||""} onChange={e=>set("bio",e.target.value)}/></Field><p className="ws-footnote">Профайл нэмэх нь нэвтрэх эрх олгохгүй; тохиргооноос эзэмшигч эрх олгоно.</p></>}
      {modal==="hours"&&<>{form.hours?.map((h,i)=><div className="ws-hour-row" key={i}><label><input type="checkbox" checked={h.is_active} onChange={e=>set("hours",form.hours.map((x,j)=>j===i?{...x,is_active:e.target.checked}:x))}/>{weekdays[(h.weekday+6)%7]}</label><input aria-label={weekdays[(h.weekday+6)%7]+" эхлэх цаг"} type="time" disabled={!h.is_active} value={h.start_time.slice(0,5)} onChange={e=>set("hours",form.hours.map((x,j)=>j===i?{...x,start_time:e.target.value}:x))}/><span>–</span><input aria-label={weekdays[(h.weekday+6)%7]+" дуусах цаг"} type="time" disabled={!h.is_active} value={h.end_time.slice(0,5)} onChange={e=>set("hours",form.hours.map((x,j)=>j===i?{...x,end_time:e.target.value}:x))}/></div>)}<div className="ws-actions"><select aria-label="Нэмэлт интервалын гараг" value={form.extraWeekday||1} onChange={e=>set("extraWeekday",Number(e.target.value))}>{weekdays.map((w,i)=><option key={i} value={(i+1)%7}>{w}</option>)}</select><Btn onClick={()=>set("hours",[...form.hours,{weekday:Number(form.extraWeekday??1),start_time:"13:00",end_time:"17:00",is_active:true}])}><Plus size={14}/>Цагийн интервал нэмэх</Btn></div></>}
      {modal==="exception"&&<><Field label="Огноо"><input required type="date" value={form.date} onChange={e=>set("date",e.target.value)}/></Field><div className="ws-form-grid"><Field label="Эхлэх"><input required type="time" value={form.start} onChange={e=>set("start",e.target.value)}/></Field><Field label="Дуусах"><input required type="time" value={form.end} onChange={e=>set("end",e.target.value)}/></Field></div><Field label="Тайлбар (үйлчлүүлэгчийн нууц мэдээлэл бүү оруул)"><input value={form.reason||""} onChange={e=>set("reason",e.target.value)}/></Field></>}
      {modal==="services"&&data.services.filter(s=>s.is_active).map(s=><label className="ws-check" key={s.id}><input type="checkbox" checked={form.service_ids?.includes(s.id)} onChange={e=>set("service_ids",e.target.checked?[...form.service_ids,s.id]:form.service_ids.filter(x=>x!==s.id))}/>{s.name}</label>)}
      {modal==="client"&&<><Field label="Нэр"><input required value={form.full_name||""} onChange={e=>set("full_name",e.target.value)}/></Field><Field label="Утас"><input required type="tel" value={form.phone||""} onChange={e=>set("phone",e.target.value)}/></Field><Field label="Имэйл"><input type="email" value={form.email||""} onChange={e=>set("email",e.target.value)}/></Field></>}
      {modal==="service"&&<><Field label="Үйлчилгээний нэр"><input required value={form.name||""} onChange={e=>set("name",e.target.value)}/></Field><Field label="Тайлбар"><textarea rows={3} value={form.description||""} onChange={e=>set("description",e.target.value)}/></Field><div className="ws-form-grid"><Field label="Үргэлжлэх минут"><input required type="number" min="15" max="240" value={form.duration_minutes} onChange={e=>set("duration_minutes",e.target.value)}/></Field><Field label="Үнэ (₮)"><input required type="number" min="0" value={form.price} onChange={e=>set("price",e.target.value)}/></Field></div><label className="ws-check"><input type="checkbox" checked={!!form.is_active} onChange={e=>set("is_active",e.target.checked)}/>Идэвхтэй үйлчилгээ</label></>}
      {modal==="staff"&&<><Field label="Бүтэн нэр"><input required value={form.full_name||""} onChange={e=>set("full_name",e.target.value)}/></Field><Field label="Google имэйл"><input required type="email" value={form.email||""} onChange={e=>set("email",e.target.value.toLowerCase())}/></Field><Field label="Эрх"><select value={form.role||"psychologist"} onChange={e=>set("role",e.target.value)}><option value="psychologist">Сэтгэл зүйч · өөрийн хуваарь</option><option value="admin">Админ · бүх захиалга удирдах</option></select></Field><p className="ws-footnote">Зөвхөн энэ имэйл эзэмшигч нэвтрэх эрхтэй. Хамтын нууц үг үүсгэхгүй.</p></>}
      {modal==="confirmMutation"&&<p>«{form.title}» үйлдлийг баталгаажуулах уу?</p>}
      {formError&&<div className="ws-error" role="alert">{formError}</div>}
      <div className="ws-form-actions"><Btn disabled={busy} onClick={()=>setModal(null)}>Буцах</Btn><button type="submit" className="ws-btn primary" disabled={busy}><Check size={16}/>{busy?"Хадгалж байна...":"Хадгалах"}</button></div>
    </form>}
    </Dialog>}
  </section>;
}


