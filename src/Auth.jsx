import brandMark from './assets/sonsogch-mark.png';
import {useEffect,useRef,useState} from 'react';
import {Flower2,ShieldCheck,ArrowUpRight} from 'lucide-react';
import config from './firebase-config.json';
const API=import.meta.env.VITE_NAMUUN_API_URL || 'https://namuun-admin.jakj8334.workers.dev';
let init;
function authModules(){
  if(!init) init=Promise.all([
    import(/* @vite-ignore */ 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
    import(/* @vite-ignore */ 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js'),
  ]).then(async ([a,b])=>{const app=a.getApps().length?a.getApp():a.initializeApp(config);const auth=b.getAuth(app);await b.setPersistence(auth,b.browserSessionPersistence);return {sdk:b,auth};}).catch(e=>{init=null;throw e;});
  return init;
}
export function apiClient(user, mfaSession=''){
  let mfaToken=mfaSession;mfaSession='';
  async function call(path,body){
    try{
      const token=await user.getIdToken();
      const resp=await fetch(API+path,{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token,...(mfaToken?{'X-Namuun-MFA':mfaToken}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
      const j=await resp.json();
      if(!resp.ok||j.error)return {data:null,error:{message:j.error?.message||j.error||'Хандах боломжгүй.',status:resp.status},count:null};
      return j;
    }catch(e){return {data:null,error:{message:'Хамгаалалттай сервертэй холбогдож чадсангүй.'},count:null};}
  }
  class Query {
    constructor(table){this.body={table,filters:[]};}
    select(select,options={}){this.body.select=select;Object.assign(this.body,options);return this;}
    eq(c,v){return this.filter(c,'eq',v);}
    neq(c,v){return this.filter(c,'neq',v);}
    gte(c,v){return this.filter(c,'gte',v);}
    gt(c,v){return this.filter(c,'gt',v);}
    lte(c,v){return this.filter(c,'lte',v);}
    lt(c,v){return this.filter(c,'lt',v);}
    in(c,v){return this.filter(c,'in',v);}
    filter(column,op,value){this.body.filters.push({column,op,value});return this;}
    order(column,options={}){this.body.order={column,ascending:options.ascending!==false};return this;}
    limit(n){this.body.limit=n;return this;}
    single(){this.body.single=true;return this;}
    maybeSingle(){return this.single();}
    then(resolve,reject){return call('/api/query',this.body).then(resolve,reject);}
  }
  return {from:table=>new Query(table),rpc:(name,args={})=>call('/api/rpc',{name,args}),clearMfa:()=>{mfaToken='';}};
}
export function SecureLogin({onLogin}){
 const [state,setState]=useState('loading'),[msg,setMsg]=useState('');
 const flow=useRef('idle'),generation=useRef(0),mounted=useRef(false),principal=useRef(null),onLoginRef=useRef(onLogin);
 onLoginRef.current=onLogin;
 const activeStaff=p=>p?.is_active===true&&['super_admin','admin','psychologist'].includes(p.role);
 async function signOutToReady(message=''){
   ++generation.current;flow.current='signout';principal.current=null;setState('checking');
   try{const {sdk,auth}=await authModules();await sdk.signOut(auth);if(auth.currentUser)throw Error('signout-incomplete');
    if(mounted.current){flow.current='idle';setMsg(message);setState('ready');}
   }catch{if(mounted.current){flow.current='blocked';setState('blocked');setMsg('Нэвтрэлтийг бүрэн дуусгаж чадсангүй. Гарахыг дахин оролдоно уу.');}}
 }
 useEffect(()=>{
  let alive=true,unsub;mounted.current=true;
  authModules().then(({sdk,auth})=>{
   if(!alive)return;
   unsub=sdk.onIdTokenChanged(auth,async user=>{
    if(!alive||['signout','blocked'].includes(flow.current))return;
    if(!user){++generation.current;principal.current=null;flow.current='idle';setState('ready');return;}
    if(principal.current===user.uid&&['checking','authorized'].includes(flow.current))return;
    const seq=++generation.current;principal.current=user.uid;flow.current='checking';setState('checking');setMsg('');
    let client,granted=false;
    try{
     if(!user.emailVerified)throw Error('unverified');
     const pre=apiClient(user),claim=await pre.rpc('claim_staff_access');
     if(!alive||seq!==generation.current||auth.currentUser?.uid!==user.uid)return;
     const p=Array.isArray(claim.data)?claim.data[0]:claim.data;
     if(claim.error||!activeStaff(p)||p.auth_method!=='google')throw Error('authorization');
     const start=await pre.rpc('google_session_start');
     const token=start.data?.session_token,expiresAt=start.data?.expires_at,expires=Date.parse(expiresAt);
     if(!start.error&&typeof token==='string'&&/^g1\.[\w-]{43}\.[\w-]{43}$/.test(token))client=apiClient(user,token);
     if(!alive||seq!==generation.current||auth.currentUser?.uid!==user.uid)return;
     if(!client||!Number.isFinite(expires)||expires<=Date.now()||expires>Date.now()+8*3600000+60000)throw Error('session');
     const checked=await client.rpc('claim_staff_access'),verified=checked.data;
     if(!alive||seq!==generation.current||auth.currentUser?.uid!==user.uid)return;
     if(checked.error||!activeStaff(verified)||verified.auth_method!=='google'||verified.session_required!==false||verified.mfa_required!==false)throw Error('authorization');
     flow.current='authorized';granted=true;
     const logout=async()=>{try{await client.rpc('google_session_logout');}finally{client.clearMfa();await sdk.signOut(auth);}};
     onLoginRef.current({profile:verified,client,expiresAt,logout});
    }catch{if(alive&&seq===generation.current)await signOutToReady('Энэ Google бүртгэлд админ системийн зөвшөөрөл байхгүй эсвэл нэвтрэлт амжилтгүй боллоо.');}
    finally{if(client&&!granted){try{await client.rpc('google_session_logout');}catch{}finally{client.clearMfa();}}}
   });
  }).catch(()=>{if(alive){setState('error');setMsg('Нэвтрэлтийн үйлчилгээ ачаалсангүй.');}});
  return()=>{alive=false;mounted.current=false;++generation.current;principal.current=null;unsub?.();};
 },[]);
 async function login(){
  if(['signout','checking','login'].includes(flow.current))return;
  ++generation.current;principal.current=null;flow.current='login';setState('checking');setMsg('');
  try{const {sdk,auth}=await authModules();const p=new sdk.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});await sdk.signInWithPopup(auth,p);}
  catch{if(mounted.current)await signOutToReady('Google нэвтрэлт дууссангүй. Дахин оролдоно уу.');}
 }
 return <main className="login-shell"><section className="login-art"><div className="brand-mark"><img src={brandMark} alt="Сайн сонсогч"/></div><div className="art-copy"><span className="eyebrow">САЙН СОНСОГЧ</span><h1>Тайван орчин.<br/>Нэгдсэн удирдлага.</h1><p>Сэтгэл зүйн үйлчилгээний өдөр тутмын ажлыг илүү цэгцтэй удирдах орчин.</p></div><div className="art-bottom"><span>Care · Clarity · Balance</span><span>© Сайн сонсогч</span></div><div className="art-orb orb-one"/><div className="art-orb orb-two"/></section>
 <section className="login-panel"><div className="login-card"><div className="login-icon"><ShieldCheck size={25}/></div><span className="eyebrow">SECURE ADMIN PORTAL</span><h2>Тавтай морилно уу</h2><p className="muted">Зөвхөн урьдчилан зөвшөөрөгдсөн Google бүртгэлээр нэвтэрнэ. Шинээр бүртгүүлэх боломжгүй.</p>
 {msg&&<div className="error-box" role="status">{msg}</div>}
 {state==='blocked'?<button type="button" className="primary-btn login-btn" onClick={()=>signOutToReady()}>Аюулгүй гарах</button>:<button className="primary-btn login-btn" disabled={state==='loading'||state==='checking'} onClick={login}>{state==='loading'?'Ачаалж байна…':state==='checking'?'Эрх шалгаж байна…':'Google-ээр нэвтрэх'} <ArrowUpRight size={17}/></button>}
 <div className="secure-note"><ShieldCheck size={15}/> Зөвхөн эрхтэй ажилтны баталгаажсан Google бүртгэл.</div><a href="https://namuun.site/" className="muted" style={{display:'block',marginTop:20}}>Үндсэн сайт руу буцах</a></div><span className="login-footer">Сайн сонсогч · Удирдлагын систем</span></section></main>;
}
export function StaffAccess({client}){
 const [rows,setRows]=useState([]),[draft,setDraft]=useState({email:'',full_name:'',role:'psychologist'}),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 async function refresh(){const r=await client.rpc('staff_access_list');if(r.error)setNotice('Эрхийн жагсаалт татаж чадсангүй.');else setRows(Array.isArray(r.data)?r.data:[]);}
 useEffect(()=>{refresh()},[client]);
 async function change(action,row){
  setBusy(true);setNotice('');
  try{const r=await client.rpc('staff_access_manage',{p_action:action,p_email:row.email,p_full_name:row.full_name||'',p_role:row.role||'psychologist'});if(r.error)throw r.error;if(action==='add')setDraft({email:'',full_name:'',role:'psychologist'});setNotice('Эрхийн тохиргоо хадгалагдлаа.');await refresh();}
  catch{setNotice('Эрхийн тохиргоо амжилтгүй.');}finally{setBusy(false);}
 }
 return <section className="content-card workspace-card"><div className="card-heading"><div><h3>Ажилтны эрхийн удирдлага</h3><p>Зөвхөн үндсэн админ шинэ ажилтан зөвшөөрнө. Google хаягаар нь эрх олгоно.</p></div></div><form className="ws-form" onSubmit={e=>{e.preventDefault();change('add',draft);}} style={{display:'grid',gap:12,padding:20}}><label>Овог нэр<input required value={draft.full_name} onChange={e=>setDraft({...draft,full_name:e.target.value})}/></label><label>Google имэйл<input required type="email" value={draft.email} onChange={e=>setDraft({...draft,email:e.target.value})}/></label><label>Эрх<select value={draft.role} onChange={e=>setDraft({...draft,role:e.target.value})}><option value="psychologist">Сэтгэл зүйч</option><option value="admin">Админ</option></select></label><button className="primary-btn" disabled={busy}>Эрх олгох</button></form>{notice&&<p role="status" style={{padding:12}}>{notice}</p>}<div className="table-wrap"><table><thead><tr><th>Нэр</th><th>Имэйл</th><th>Эрх</th><th>Төлөв</th><th>Үйлдэл</th></tr></thead><tbody>{rows.map(r=><tr key={r.email}><td>{r.full_name}</td><td>{r.email}</td><td>{r.role}</td><td>{r.is_active?'Идэвхтэй':'Идэвхгүй'}</td><td>{r.role!=='super_admin'&&<button className="text-btn" disabled={busy} onClick={()=>change(r.is_active?'disable':'enable',r)}>{r.is_active?'Эрх цуцлах':'Сэргээх'}</button>}</td></tr>)}</tbody></table></div></section>
}

