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
export function apiClient(user){
  async function call(path,body){
    try{
      const token=await user.getIdToken();
      const resp=await fetch(API+path,{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
      const j=await resp.json();
      if(!resp.ok||j.error)return {data:null,error:{message:j.error?.message||j.error||'Хандах боломжгүй.'},count:null};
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
  return {from:table=>new Query(table),rpc:(name,args={})=>call('/api/rpc',{name,args})};
}
export function SecureLogin({onLogin}){
 const [state,setState]=useState('loading'),[msg,setMsg]=useState(''),[secret,setSecret]=useState(null),[otp,setOtp]=useState(''),[hints,setHints]=useState([]),[factor,setFactor]=useState('');
 const flow=useRef('idle'), generation=useRef(0), mounted=useRef(false), resolverRef=useRef(null), onLoginRef=useRef(onLogin);
 onLoginRef.current=onLogin;
 const clearSensitive=()=>{setSecret(null);setOtp('');setHints([]);setFactor('');resolverRef.current=null;};
 const googleProvider=sdk=>{const p=new sdk.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});return p;};
 const isCode=value=>/^\d{6}$/.test(value);
 async function signOutToReady(message=''){
   ++generation.current;flow.current='signout';clearSensitive();setState('checking');
   try{
     const {sdk,auth}=await authModules();
     await sdk.signOut(auth);
     if(auth.currentUser)throw Error('signout-incomplete');
     if(mounted.current){flow.current='idle';setMsg(message);setState('ready');}
   }catch{
     if(mounted.current){flow.current='blocked';setState('blocked');setMsg('Нэвтрэлтийг бүрэн дуусгаж чадсангүй. Гарахыг дахин оролдоно уу.');}
   }
 }
 useEffect(()=>{
   let alive=true,unsub;
   mounted.current=true;
   authModules().then(({sdk,auth})=>{
     if(!alive)return;
     unsub=sdk.onIdTokenChanged(auth,async user=>{
       if(!alive)return;
       if(['enrolling','signout','blocked'].includes(flow.current))return;
       if(!user){
         if(flow.current==='challenge')return;
         ++generation.current;clearSensitive();setState('ready');return;
       }
       const seq=++generation.current;
       flow.current='checking';setState('checking');setOtp('');
       const client=apiClient(user);
       const r=await client.rpc('claim_staff_access');
       const p=Array.isArray(r.data)?r.data[0]:r.data;
       if(!alive||seq!==generation.current||auth.currentUser?.uid!==user.uid)return;
       // Fail closed: allowlist, active role and explicit server MFA result are mandatory.
       if(r.error||!p?.is_active||!['super_admin','admin','psychologist'].includes(p.role)||typeof p.mfa_required!=='boolean'){
         await signOutToReady('Энэ бүртгэлд админ системийн зөвшөөрөл байхгүй эсвэл хамгаалалттай сервер бэлэн биш байна.');return;
       }
       if(p.mfa_required===true){
         clearSensitive();
         if(!user.emailVerified){
           await signOutToReady('Google имэйлээ баталгаажуулсан бүртгэлээр нэвтэрнэ үү.');return;
         }
         let enrolled;
         try{enrolled=sdk.multiFactor(user).enrolledFactors;}catch{
           await signOutToReady('Хоёр шатлалт хамгаалалтыг шалгаж чадсангүй.');return;
         }
         // Any previously enrolled factor requires a fresh login; never enroll a
         // replacement factor from an incomplete existing session.
         if(enrolled.length){
           flow.current='reauth-required';setState('reauth-required');
           setMsg('Хоёр шатлалт баталгаажуулалттай шинэ нэвтрэлт шаардлагатай.');return;
         }
         flow.current='enroll-start';setState('enroll-start');setMsg('Энэ бүртгэлд эрх олгогдсон. Authenticator тохируулсны дараа л нэвтэрнэ.');return;
       }
       clearSensitive();flow.current='authenticated';
       // The backend checks the Firebase ID token second-factor claim again on every data request.
       onLoginRef.current({profile:p,client,logout:()=>sdk.signOut(auth)});
     });
   }).catch(()=>{if(alive){setState('error');setMsg('Нэвтрэлтийн үйлчилгээ ачаалсангүй.');}});
   return()=>{alive=false;mounted.current=false;++generation.current;resolverRef.current=null;unsub?.();};
 },[]);
 async function login(){
   if(['signout','enrolling','challenge'].includes(flow.current))return;
   flow.current='login';++generation.current;clearSensitive();setState('checking');setMsg('');
   try{
     const {sdk,auth}=await authModules();
     await sdk.signInWithPopup(auth,googleProvider(sdk));
     // The token listener must check authorization and MFA before showing the dashboard.
   }catch(e){
     if(!mounted.current)return;
     if(e?.code==='auth/multi-factor-auth-required'){
       try{
         const {sdk,auth}=await authModules();
         const resolver=sdk.getMultiFactorResolver(auth,e);
         const supported=resolver.hints.filter(h=>h.factorId===sdk.TotpMultiFactorGenerator.FACTOR_ID);
         if(!supported.length){await signOutToReady('Дэмжигдэх Authenticator арга олдсонгүй. Үндсэн админтай холбоо барина уу.');return;}
         resolverRef.current=resolver;setHints(supported.map((h,i)=>({uid:h.uid,name:h.displayName||'Authenticator '+(i+1)})));setFactor(supported[0].uid);setOtp('');flow.current='challenge';setState('challenge');setMsg('');
       }catch{await signOutToReady('Хоёр шатлалт баталгаажуулалтыг эхлүүлж чадсангүй.');}
     }else{
       await signOutToReady('Google нэвтрэлт дууссангүй. Дахин оролдоно уу.');
     }
   }
 }
 async function beginEnrollment(){
   if(flow.current!=='enroll-start')return;
   flow.current='enrolling';++generation.current;clearSensitive();setState('enroll-busy');setMsg('');
   try{
     const {sdk,auth}=await authModules(),user=auth.currentUser;
     if(!user?.emailVerified||sdk.multiFactor(user).enrolledFactors.length)throw Error('reauth-required');
     // Enrollment is a sensitive operation. Ask Google to reauthenticate first, then
     // create the secret only after a new server-side allowlist check.
     await sdk.reauthenticateWithPopup(user,googleProvider(sdk));
     if(auth.currentUser?.uid!==user.uid||!auth.currentUser?.emailVerified)throw Error('reauth-required');
     const r=await apiClient(user).rpc('claim_staff_access');
     const p=Array.isArray(r.data)?r.data[0]:r.data;
     if(r.error||!p?.is_active||!['super_admin','admin','psychologist'].includes(p.role)||p.mfa_required!==true||sdk.multiFactor(user).enrolledFactors.length)throw Error('authorization');
     const session=await sdk.multiFactor(user).getSession();
     const value=await sdk.TotpMultiFactorGenerator.generateSecret(session);
     if(auth.currentUser?.uid!==user.uid||!value?.secretKey||!mounted.current)throw Error('secret');
     // The secret is rendered in memory only. No external QR generator, storage or log.
     setSecret(value);setOtp('');flow.current='enroll-code';setState('enroll-code');
   }catch(e){
     if(!mounted.current)return;
     if(e?.code==='auth/popup-closed-by-user'||e?.code==='auth/cancelled-popup-request'){
       flow.current='enroll-start';setState('enroll-start');setMsg('Google баталгаажуулалт дууссангүй. Дахин оролдоно уу.');
     }else await signOutToReady('Authenticator тохируулж чадсангүй. Нэвтрээд дахин оролдоно уу. Хэрэв давтагдвал үндсэн админд хандана уу.');
   }
 }
 async function enroll(e){
   e.preventDefault();
   if(flow.current!=='enroll-code'||!secret||!isCode(otp))return;
   flow.current='enrolling';setState('enroll-busy');setMsg('');
   try{
     const {sdk,auth}=await authModules(),user=auth.currentUser;
     if(!user?.emailVerified||sdk.multiFactor(user).enrolledFactors.length)throw Error('authorization');
     const assertion=sdk.TotpMultiFactorGenerator.assertionForEnrollment(secret,otp);
     await sdk.multiFactor(user).enroll(assertion,'Namuun Authenticator');
     // Enrollment does not itself authorize the old session. Destroy the enrollment
     // secret/session, require Google login again and resolve the real TOTP challenge.
     await signOutToReady('Authenticator амжилттай тохирлоо. Google-ээр дахин нэвтэрч, 6 оронтой кодоо оруулна уу.');
   }catch(e){
     if(!mounted.current)return;
     setOtp('');
     if(e?.code==='auth/invalid-verification-code'||e?.code==='auth/invalid-verification-id'||e?.code==='auth/missing-verification-code'){
       flow.current='enroll-code';setState('enroll-code');setMsg('Код буруу байна. Authenticator дээрх шинэ 6 оронтой кодыг шалгана уу.');
     }else await signOutToReady('Authenticator баталгаажуулалт дууссангүй. Дахин нэвтэрч шинээр тохируулна уу.');
   }
 }
 async function resolveChallenge(e){
   e.preventDefault();
   if(flow.current!=='challenge'||!isCode(otp)||!resolverRef.current||!hints.some(h=>h.uid===factor))return;
   const resolver=resolverRef.current;
   flow.current='resolving';setState('challenge-busy');setMsg('');
   try{
     const {sdk}=await authModules();
     const assertion=sdk.TotpMultiFactorGenerator.assertionForSignIn(factor,otp);
     await resolver.resolveSignIn(assertion);
     // Only the token listener and an explicit server MFA authorization grant access.
     resolverRef.current=null;setOtp('');setHints([]);setFactor('');
   }catch(e){
     if(!mounted.current)return;
     setOtp('');
     if(e?.code==='auth/invalid-verification-code'||e?.code==='auth/missing-verification-code'){
       flow.current='challenge';setState('challenge');setMsg('Код буруу эсвэл солигдсон байна. Authenticator дээрх одоогийн кодыг оруулна уу.');
     }else await signOutToReady('Хоёр шатлалт баталгаажуулалтын хугацаа дууссан эсвэл алдаа гарлаа. Дахин Google-ээр нэвтэрнэ үү.');
   }
 }
 const isEnrollment=state==='enroll-start'||state==='enroll-code'||state==='enroll-busy';
 const isChallenge=state==='challenge'||state==='challenge-busy';
 const secretStyle={display:'block',fontFamily:'monospace',fontSize:16,letterSpacing:1,overflowWrap:'anywhere',border:'1px solid #ced8c9',padding:12,borderRadius:9,background:'#f0f5ed',userSelect:'text'};
 const secondaryStyle={display:'flex',justifyContent:'center',width:'100%',marginTop:10};
 const otpInput=<label className="field-label" style={{display:'grid',gap:8,textAlign:'left',margin:'12px 0'}}>Authenticator код
   <input aria-label="Authenticator 6 оронтой код" type="text" inputMode="numeric" autoComplete="off" required pattern="[0-9]{6}" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,'').slice(0,6))} style={{width:'100%',padding:13,border:'1px solid #cbd7c9',borderRadius:9,fontSize:22,letterSpacing:7,textAlign:'center'}}/>
 </label>;
 return <main className="login-shell"><section className="login-art"><div className="brand-mark"><Flower2 size={27}/></div><div className="art-copy"><span className="eyebrow">NAMUUN PSYCHOLOGIST</span><h1>Тайван орчин.<br/>Нэгдсэн удирдлага.</h1><p>Сэтгэл зүйн үйлчилгээний өдөр тутмын ажлыг илүү цэгцтэй удирдах орчин.</p></div><div className="art-bottom"><span>Care · Clarity · Balance</span><span>© Namuun</span></div><div className="art-orb orb-one"/><div className="art-orb orb-two"/></section>
 <section className="login-panel"><div className="login-card"><div className="login-icon"><ShieldCheck size={25}/></div><span className="eyebrow">SECURE ADMIN PORTAL</span>
 <h2>{isEnrollment?'Хоёр шатлалт хамгаалалт тохируулах':isChallenge?'Хоёр шатлалт баталгаажуулалт':'Тавтай морилно уу'}</h2>
 {!isEnrollment&&!isChallenge&&<p className="muted">Зөвшөөрөгдсөн Google бүртгэл болон Authenticator кодоор нэвтэрнэ. Шинээр бүртгүүлэх боломжгүй.</p>}
 {msg&&<div className="error-box" role="status">{msg}</div>}
 {state==='enroll-start'&&<><p className="muted">Google Authenticator эсвэл ижил төрлийн үнэгүй Authenticator апп бэлтгэнэ үү. Google бүртгэлээ дахин баталгаажуулсны дараа нэг удаагийн тохиргооны түлхүүр гарна.</p><button type="button" className="primary-btn login-btn" onClick={beginEnrollment}>Authenticator тохируулах <ArrowUpRight size={17}/></button><button type="button" className="text-btn" style={secondaryStyle} onClick={()=>signOutToReady()}>Цуцлах, гарах</button></>}
 {state==='enroll-busy'&&<button type="button" className="primary-btn login-btn" disabled>Баталгаажуулж байна…</button>}
 {state==='enroll-code'&&secret&&<form onSubmit={enroll} autoComplete="off">
   <ol style={{paddingLeft:20,textAlign:'left',fontSize:13,lineHeight:1.6}}><li>Authenticator апп нээгээд шинэ бүртгэл нэмнэ.</li><li>Тохиргооны түлхүүр оруулах (Enter a setup key) сонголтыг сонгоно.</li><li>Нэр: <strong>Namuun</strong>. Төрөл: цаг хугацаанд суурилсан (Time based).</li><li>Доорх түлхүүрийг зөвхөн Authenticator аппдаа оруулна.</li></ol>
   <code style={secretStyle} aria-label="Authenticator тохиргооны түлхүүр">{secret.secretKey}</code><p className="muted" style={{fontSize:12}}>Түлхүүрээ бусдад бүү илгээ, дэлгэцийн зураг бүү хадгал. Тохиргоо дуусмагц энэ түлхүүр энд алга болно.</p>
   {otpInput}<button type="submit" className="primary-btn login-btn" disabled={!isCode(otp)}>Тохиргоог батлах</button><button type="button" className="text-btn" style={secondaryStyle} onClick={()=>signOutToReady()}>Цуцлах, гарах</button>
 </form>}
 {isChallenge&&<form onSubmit={resolveChallenge} autoComplete="off"><p className="muted">Authenticator апп дахь Namuun бүртгэлийн одоогийн 6 оронтой кодыг оруулна уу.</p>{hints.length>1&&<label style={{display:'grid',gap:7}}>Authenticator сонгох<select value={factor} disabled={state==='challenge-busy'} onChange={e=>setFactor(e.target.value)} style={{padding:10,border:'1px solid #cbd7c9',borderRadius:8}}>{hints.map(h=><option key={h.uid} value={h.uid}>{h.name}</option>)}</select></label>}{otpInput}<button className="primary-btn login-btn" type="submit" disabled={state==='challenge-busy'||!isCode(otp)}>{state==='challenge-busy'?'Шалгаж байна…':'Код баталгаажуулах'}</button><button className="text-btn" type="button" style={secondaryStyle} disabled={state==='challenge-busy'} onClick={()=>signOutToReady()}>Цуцлах, өөр бүртгэлээр нэвтрэх</button></form>}
 {state==='reauth-required'&&<button type="button" className="primary-btn login-btn" onClick={()=>signOutToReady('Google-ээр дахин нэвтэрч Authenticator кодоо оруулна уу.')}>Гараад дахин нэвтрэх</button>}
 {state==='blocked'&&<button type="button" className="primary-btn login-btn" onClick={()=>signOutToReady()}>Аюулгүй гарах</button>}
 {!isEnrollment&&!isChallenge&&!['reauth-required','blocked'].includes(state)&&<button className="primary-btn login-btn" disabled={state==='loading'||state==='checking'} onClick={login}>{state==='loading'?'Ачаалж байна…':state==='checking'?'Эрх шалгаж байна…':'Google-ээр нэвтрэх'} <ArrowUpRight size={17}/></button>}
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
