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
 const [state,setState]=useState('loading'),[msg,setMsg]=useState(''),[setup,setSetup]=useState(null),[otp,setOtp]=useState('');
 const flow=useRef('idle'), generation=useRef(0), mounted=useRef(false), principal=useRef(null), onLoginRef=useRef(onLogin);
 onLoginRef.current=onLogin;
 const clear=()=>{setSetup(null);setOtp('');};
 const providerFor=sdk=>{const p=new sdk.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});return p;};
 const isCode=value=>/^\d{6}$/.test(value);
 const activeStaff=p=>p?.is_active===true&&['super_admin','admin','psychologist'].includes(p.role);
 async function signOutToReady(message=''){
   ++generation.current;flow.current='signout';principal.current=null;clear();setState('checking');
   try{
     const {sdk,auth}=await authModules();
     await sdk.signOut(auth);if(auth.currentUser)throw Error('signout-incomplete');
     if(mounted.current){flow.current='idle';setMsg(message);setState('ready');}
   }catch{
     if(mounted.current){flow.current='blocked';setState('blocked');setMsg('Нэвтрэлтийг бүрэн дуусгаж чадсангүй. Гарахыг дахин оролдоно уу.');}
   }
 }
 useEffect(()=>{
   let alive=true,unsub;mounted.current=true;
   authModules().then(({sdk,auth})=>{
     if(!alive)return;
     unsub=sdk.onIdTokenChanged(auth,async user=>{
       if(!alive||flow.current==='signout'||flow.current==='blocked')return;
       if(!user){++generation.current;principal.current=null;clear();flow.current='idle';setState('ready');return;}
       if(principal.current===user.uid&&['enroll-start','enroll-busy','enroll-code','challenge','confirm-busy','verify-busy','authorized'].includes(flow.current))return;
       const seq=++generation.current;principal.current=user.uid;clear();flow.current='checking';setState('checking');
       const r=await apiClient(user).rpc('claim_staff_access');const p=Array.isArray(r.data)?r.data[0]:r.data;
       if(!alive||seq!==generation.current||auth.currentUser?.uid!==user.uid)return;
       // Google alone is not an admin session. An explicit allowlist decision and
       // an app-level MFA requirement are mandatory BEFORE enrollment/challenge.
       if(r.error||!user.emailVerified||!activeStaff(p)||p.mfa_required!==true||typeof p.mfa_enrolled!=='boolean'){
         await signOutToReady('Энэ бүртгэлд админ системийн зөвшөөрөл байхгүй эсвэл хамгаалалттай сервер бэлэн биш байна.');return;
       }
       setMsg('');
       flow.current=p.mfa_enrolled?'challenge':p.mfa_pending===true?'enroll-code':'enroll-start';setState(flow.current);
     });
   }).catch(()=>{if(alive){setState('error');setMsg('Нэвтрэлтийн үйлчилгээ ачаалсангүй.');}});
   return()=>{alive=false;mounted.current=false;++generation.current;principal.current=null;unsub?.();};
 },[]);
 async function login(){
   if(['signout','enroll-busy','confirm-busy','verify-busy'].includes(flow.current))return;
   ++generation.current;principal.current=null;flow.current='login';clear();setState('checking');setMsg('');
   try{
     const {sdk,auth}=await authModules();await sdk.signInWithPopup(auth,providerFor(sdk));
     // The token listener performs the allowlist check. No first-factor dashboard is mounted.
   }catch(e){
     if(!mounted.current)return;
     await signOutToReady('Google нэвтрэлт дууссангүй. Дахин оролдоно уу.');
   }
 }
 async function beginEnrollment(){
   if(flow.current!=='enroll-start')return;
   flow.current='enroll-busy';setState('enroll-busy');clear();setMsg('');
   const seq=++generation.current;
   try{
     const {sdk,auth}=await authModules(),user=auth.currentUser;
     if(!user?.emailVerified||user.uid!==principal.current)throw Error('authorization');
     // Re-authenticate an older Google browser session before allocating a secret.
     const tokenInfo=await user.getIdTokenResult();
     if(!Number.isFinite(Date.parse(tokenInfo.authTime))||Date.now()-Date.parse(tokenInfo.authTime)>10*60*1000){await signOutToReady('Тохиргооны түлхүүр гаргахаас өмнө Google-ээр шинээр нэвтэрнэ үү.');return;}
     if(auth.currentUser?.uid!==user.uid||!auth.currentUser?.emailVerified)throw Error('authorization');
     if(!mounted.current||seq!==generation.current)return;
     const client=apiClient(user),claim=await client.rpc('claim_staff_access'),p=Array.isArray(claim.data)?claim.data[0]:claim.data;
     if(!mounted.current||seq!==generation.current||auth.currentUser?.uid!==principal.current)return;
     if(claim.error||!activeStaff(p)||p.mfa_required!==true||p.mfa_enrolled!==false)throw Error('authorization');
     if(p.mfa_pending===true){flow.current='enroll-code';setState('enroll-code');return;}
     const r=await client.rpc('mfa_begin');
     if(!mounted.current||seq!==generation.current||auth.currentUser?.uid!==principal.current)return;
     if(r.error||!r.data||typeof r.data.secret!=='string'||!/^[A-Z2-7]+=*$/i.test(r.data.secret)){
       flow.current='enroll-start';setState('enroll-start');setMsg('Түлхүүр гаргаж чадсангүй. Өмнө түлхүүрээ Authenticator-д нэмсэн бол доорх «Өмнө нэмсэн кодоор батлах» сонголтыг ашиглана уу. Үгүй бол үндсэн админтай холбоо барина уу.');return;
     }
     // Only keep the enrollment key in React component memory, never local/session storage,
     // URL, analytics, console, clipboard API or third-party QR services.
     setSetup({secret:r.data.secret,issuer:typeof r.data.issuer==='string'?r.data.issuer:'Namuun',account:typeof r.data.account==='string'?r.data.account:''});
     flow.current='enroll-code';setState('enroll-code');
   }catch(e){
     if(!mounted.current||seq!==generation.current)return;
     flow.current='enroll-start';setState('enroll-start');
     setMsg('Тохиргоог эхлүүлж чадсангүй. Google бүртгэлээ шалгаад дахин оролдоно уу.');
   }
 }
 function existingSetup(){
   if(flow.current!=='enroll-start')return;
   clear();flow.current='enroll-code';setState('enroll-code');setMsg('');
 }
 async function completeMfa(e,enrollment){
   e.preventDefault();
   if(flow.current!==(enrollment?'enroll-code':'challenge')||!isCode(otp))return;
   flow.current=enrollment?'confirm-busy':'verify-busy';setState(flow.current);setMsg('');
   const seq=++generation.current;let client=null,granted=false;
   try{
     const {sdk,auth}=await authModules(),user=auth.currentUser;
     if(!user?.emailVerified||user.uid!==principal.current)throw Error('authorization');
     const pre=apiClient(user),r=await pre.rpc(enrollment?'mfa_confirm':'mfa_verify',{p_code:otp});
     const token=r.data?.mfa_token,expiresAt=r.data?.expires_at,expires=Date.parse(expiresAt);
     if(typeof token==='string'&&token.length>=32)client=apiClient(user,token);
     if(!mounted.current||seq!==generation.current||auth.currentUser?.uid!==user.uid)return;
     if(r.error){
       setOtp('');flow.current=enrollment?'enroll-code':'challenge';setState(flow.current);
       setMsg(r.error.status===429?'Олон удаа буруу оролдлоо. Түр хүлээгээд дахин оролдоно уу.':'Код буруу, хугацаа дууссан эсвэл саяхан ашиглагдсан байна. Authenticator дээрх дараагийн шинэ кодыг оруулна уу.');return;
     }
     if(typeof token!=='string'||token.length<32||!Number.isFinite(expires)||expires<=Date.now()||expires>Date.now()+31*60*1000)throw Error('session');
     if(!client)throw Error('session');
     const claim=await client.rpc('claim_staff_access'),p=Array.isArray(claim.data)?claim.data[0]:claim.data;
     if(!mounted.current||seq!==generation.current||auth.currentUser?.uid!==user.uid)return;
     // A valid second-factor session plus a fresh allowlist result is required,
     // and the backend validates the bound X-Namuun-MFA header on each request.
     if(claim.error||!activeStaff(p)||p.mfa_required!==false)throw Error('authorization');
     clear();flow.current='authorized';granted=true;
     const logout=async()=>{try{await client.rpc('mfa_logout');}catch{}finally{client.clearMfa();await sdk.signOut(auth);}};
     onLoginRef.current({profile:p,client,expiresAt,logout});
   }catch{
     if(mounted.current&&seq===generation.current)await signOutToReady('Хоёр шатлалт баталгаажуулалт дууссангүй. Google-ээр дахин нэвтэрнэ үү.');
   }finally{
     // Do not leave a second-factor session behind if the authorization check,
     // identity check, or mounted UI was invalidated during asynchronous work.
     if(client&&!granted){try{await client.rpc('mfa_logout');}catch{}finally{client.clearMfa();}}
   }
 }
 const isEnrollment=['enroll-start','enroll-busy','enroll-code','confirm-busy'].includes(state);
 const isChallenge=['challenge','verify-busy'].includes(state);
 const secretStyle={display:'block',fontFamily:'monospace',fontSize:16,letterSpacing:1,overflowWrap:'anywhere',border:'1px solid #ced8c9',padding:12,borderRadius:9,background:'#f0f5ed',userSelect:'text'};
 const secondaryStyle={display:'flex',justifyContent:'center',width:'100%',marginTop:10};
 const busy=state==='confirm-busy'||state==='verify-busy';
 const otpInput=<label className="field-label" style={{display:'grid',gap:8,textAlign:'left',margin:'12px 0'}}>Authenticator код
   <input aria-label="Authenticator 6 оронтой код" type="text" inputMode="numeric" autoComplete="off" required pattern="[0-9]{6}" maxLength={6} disabled={busy} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,'').slice(0,6))} style={{width:'100%',padding:13,border:'1px solid #cbd7c9',borderRadius:9,fontSize:22,letterSpacing:7,textAlign:'center'}}/>
 </label>;
 return <main className="login-shell"><section className="login-art"><div className="brand-mark"><Flower2 size={27}/></div><div className="art-copy"><span className="eyebrow">NAMUUN PSYCHOLOGIST</span><h1>Тайван орчин.<br/>Нэгдсэн удирдлага.</h1><p>Сэтгэл зүйн үйлчилгээний өдөр тутмын ажлыг илүү цэгцтэй удирдах орчин.</p></div><div className="art-bottom"><span>Care · Clarity · Balance</span><span>© Namuun</span></div><div className="art-orb orb-one"/><div className="art-orb orb-two"/></section>
 <section className="login-panel"><div className="login-card"><div className="login-icon"><ShieldCheck size={25}/></div><span className="eyebrow">SECURE ADMIN PORTAL</span>
 <h2>{isEnrollment?'Хоёр шатлалт хамгаалалт тохируулах':isChallenge?'Хоёр шатлалт баталгаажуулалт':'Тавтай морилно уу'}</h2>
 {!isEnrollment&&!isChallenge&&<p className="muted">Зөвшөөрөгдсөн Google бүртгэл болон Authenticator кодоор нэвтэрнэ. Шинээр бүртгүүлэх боломжгүй.</p>}
 {msg&&<div className="error-box" role="status">{msg}</div>}
 {state==='enroll-start'&&<><p className="muted">Google Authenticator эсвэл ижил төрлийн үнэгүй Authenticator апп бэлтгэнэ үү. Тохиргооны түлхүүр <strong>зөвхөн нэг удаа</strong> гарна. Алдахгүйгээр аппдаа нэмэхэд бэлэн болсон үед эхлүүлээрэй.</p><button type="button" className="primary-btn login-btn" onClick={beginEnrollment}>Authenticator тохируулах <ArrowUpRight size={17}/></button><button type="button" className="text-btn" style={secondaryStyle} onClick={existingSetup}>Өмнө нэмсэн кодоор батлах</button><button type="button" className="text-btn" style={secondaryStyle} onClick={()=>signOutToReady()}>Цуцлах, гарах</button></>}
 {state==='enroll-busy'&&<button type="button" className="primary-btn login-btn" disabled>Баталгаажуулж байна…</button>}
 {['enroll-code','confirm-busy'].includes(state)&&<form onSubmit={e=>completeMfa(e,true)} autoComplete="off">
   {setup?<><ol style={{paddingLeft:20,textAlign:'left',fontSize:13,lineHeight:1.6}}><li>Authenticator апп нээгээд шинэ бүртгэл нэмнэ.</li><li>Тохиргооны түлхүүр оруулах (Enter a setup key) сонголтыг сонгоно.</li><li>Нэр: <strong>{setup.issuer}</strong>. Төрөл: цаг хугацаанд суурилсан (Time based).</li><li>Доорх түлхүүрийг зөвхөн Authenticator аппдаа оруулна.</li></ol>
   <code style={secretStyle} aria-label="Authenticator тохиргооны түлхүүр">{setup.secret}</code><p className="muted" style={{fontSize:12}}>Түлхүүрээ бусдад бүү илгээ, дэлгэцийн зураг бүү хадгал. Тохиргоо дуусмагц түлхүүр эндээс алга болно.</p></>:<p className="muted">Өмнө нь Authenticator аппад нэмсэн Namuun бүртгэлийн кодоо оруулна уу. Түлхүүрээ хадгалж чадаагүй бол үндсэн админтай холбогдоно уу.</p>}
   {otpInput}<button type="submit" className="primary-btn login-btn" disabled={busy||!isCode(otp)}>{busy?'Шалгаж байна…':'Тохиргоог батлах'}</button><button type="button" className="text-btn" style={secondaryStyle} disabled={busy} onClick={()=>signOutToReady()}>Цуцлах, гарах</button>
 </form>}
 {isChallenge&&<form onSubmit={e=>completeMfa(e,false)} autoComplete="off"><p className="muted">Authenticator апп дахь Namuun бүртгэлийн одоогийн 6 оронтой кодыг оруулна уу.</p>{otpInput}<button className="primary-btn login-btn" type="submit" disabled={busy||!isCode(otp)}>{busy?'Шалгаж байна…':'Код баталгаажуулах'}</button><button className="text-btn" type="button" style={secondaryStyle} disabled={busy} onClick={()=>signOutToReady()}>Цуцлах, өөр бүртгэлээр нэвтрэх</button></form>}
 {state==='blocked'&&<button type="button" className="primary-btn login-btn" onClick={()=>signOutToReady()}>Аюулгүй гарах</button>}
 {!isEnrollment&&!isChallenge&&state!=='blocked'&&<button className="primary-btn login-btn" disabled={state==='loading'||state==='checking'} onClick={login}>{state==='loading'?'Ачаалж байна…':state==='checking'?'Эрх шалгаж байна…':'Google-ээр нэвтрэх'} <ArrowUpRight size={17}/></button>}
 <div className="secure-note"><ShieldCheck size={15}/> Эрхтэй, хоёр шатлалт баталгаажуулалттай ажилтнуудын орчин.</div><a href="https://namuun.site/" className="muted" style={{display:'block',marginTop:20}}>Үндсэн сайт руу буцах</a></div><span className="login-footer">Namuun Management System</span></section></main>;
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

