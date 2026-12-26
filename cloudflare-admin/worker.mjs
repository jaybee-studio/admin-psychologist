// Namuun admin Worker. Never bundle into the public frontend.
// Bind env.DB to a NEW isolated D1 database. Deploy after security review.
const now=()=>new Date().toISOString(), id=()=>crypto.randomUUID();
const config=env=>{if(!env.DB||!env.ADMIN_EMAIL||!env.FIREBASE_PROJECT_ID||! /^[a-z][a-z0-9-]{4,29}$/.test(env.FIREBASE_PROJECT_ID))throw err('Admin access is not configured',503);return env.FIREBASE_PROJECT_ID;};
function err(message,status=400){return Object.assign(new Error(message),{status})}
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"}});
const b64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
const decode=s=>JSON.parse(new TextDecoder().decode(b64(s)));
const email=v=>{const s=String(v??'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)||s.length>254)throw err('Invalid email');return s};
const optEmail=v=>v?email(v):null;
const str=(v,max,min=0)=>{if(typeof v!=='string'||v.trim().length<min||v.trim().length>max)throw err('Invalid text');return v.trim()};
const uuid=v=>{if(typeof v!=='string'||! /^(?:[\da-f]{32}|[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})$/i.test(v))throw err('Invalid record id');return v};
const time=v=>{if(typeof v!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/.test(v)||!Number.isFinite(+new Date(v)))throw err('Explicit timezone offset required');const d=new Date(v);if(d.getUTCSeconds()!==0||d.getUTCMilliseconds()!==0)throw err('Use whole-minute appointment times');return d.toISOString()};
const duration=v=>{const n=Number(v);if(!Number.isInteger(n)||n<15||n>240)throw err('Invalid duration');return n};
const money=v=>{const n=Number(v);if(v===null||v===''||!Number.isFinite(n)||n<0||n>1e10||Math.abs(n*100-Math.round(n*100))>0.0001)throw err('Invalid price');return n};
const addMinutes=(v,m)=>new Date(+new Date(v)+m*60000).toISOString();
const p=(db,q,...args)=>db.prepare(q).bind(...args);
const one=(db,q,...args)=>p(db,q,...args).first();
const all=async(db,q,...args)=>(await p(db,q,...args).all()).results||[];
const bool=v=>v===true||v===1||v==='1';
const asObj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
const isAdmin=a=>a.role==='admin'||a.role==='super_admin';
const owner=a=>{if(a.role!=='super_admin')throw err('Owner access required',403)};
const admin=a=>{if(!isAdmin(a))throw err('Admin access required',403)};

const CERT_URL='https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let keyCache={until:0,keys:null};
async function certs(force=false,fetcher=fetch){
 if(!force&&keyCache.keys&&keyCache.until>Date.now())return keyCache.keys;
 const response=await fetcher(CERT_URL,{redirect:'error',headers:{Accept:'application/json'}});
 if(!response.ok)throw err('Google certificate service unavailable',503);
 const keys=await response.json(),names=Object.keys(keys??{});if(!keys||Array.isArray(keys)||!names.length||names.length>20||names.some(k=>typeof keys[k]!=='string'))throw err('Invalid Google certificates',503);
 const maxage=Number((response.headers?.get('cache-control')||'').match(/max-age=(\d+)/)?.[1]??300);
 keyCache={keys,until:Date.now()+Math.min(86400,Math.max(0,maxage))*1000};return keys;
}
// WebCrypto imports the SubjectPublicKeyInfo embedded in Google's fixed TLS
// X509 certificates; extract just that ASN.1 element. No token-selected key URL.
export function certificateSPKI(pem){
 if(typeof pem!=='string'||pem.length>20000||!pem.startsWith('-----BEGIN CERTIFICATE-----'))throw err('Invalid signing certificate',503);
 const data=Uint8Array.from(atob(pem.replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s/g,'')),x=>x.charCodeAt(0));
 const read=(pos)=>{const start=pos;if(pos+2>data.length)throw err('Invalid certificate',503);const tag=data[pos++];let n=data[pos++];if(n&128){let len=n&127;n=0;if(!len||len>4||pos+len>data.length)throw err('Invalid certificate',503);while(len--)n=n*256+data[pos++];}if(pos+n>data.length)throw err('Invalid certificate',503);return {tag,start,body:pos,end:pos+n}};
 const outer=read(0),tbs=read(outer.body);if(outer.tag!==48||tbs.tag!==48)throw err('Invalid certificate',503);
 let pos=tbs.body;if(data[pos]===160)pos=read(pos).end;
 for(let i=0;i<5;i++)pos=read(pos).end;const spki=read(pos);
 if(spki.tag!==48||spki.end>tbs.end)throw err('Invalid certificate',503);
 return data.slice(spki.start,spki.end);
}
export async function validateFirebase(token,projectId,fetcher=fetch){
 try {
  if(typeof token!=='string'||token.length>16000)throw err('Google login required',401);
  const parts=token.split('.');if(parts.length!==3||parts.some(s=>!s||!/^[\w-]+$/.test(s)))throw err('Invalid ID token',401);
  const h=decode(parts[0]),c=decode(parts[1]);if(h.alg!=='RS256'||typeof h.kid!=='string'||h.kid.length>200)throw err('Invalid ID token',401);
  const t=Math.floor(Date.now()/1000);
  if(c.iss!=='https://securetoken.google.com/'+projectId||c.aud!==projectId||!Number.isFinite(c.exp)||c.exp<=t||!Number.isFinite(c.iat)||c.iat>t+60||!Number.isFinite(c.auth_time)||c.auth_time>t+60||c.auth_time<t-43200||(c.nbf!==undefined&&(!Number.isFinite(c.nbf)||c.nbf>t+60))||c.exp<=c.iat||c.exp-c.iat>3700||c.firebase?.sign_in_provider!=='google.com'||c.firebase?.tenant!=null||c.email_verified!==true)
   throw err('Invalid Google ID token',401);
  if(typeof c.sub!=='string'||!c.sub||c.sub.length>128||!c.email)throw err('Verified Google login required',401);
  let keys=await certs(false,fetcher),pem=Object.hasOwn(keys,h.kid)?keys[h.kid]:null;if(!pem){keys=await certs(true,fetcher);pem=Object.hasOwn(keys,h.kid)?keys[h.kid]:null}
  if(!pem)throw err('Invalid Google signing key',401);
  const key=await crypto.subtle.importKey('spki',certificateSPKI(pem),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,b64(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1])))throw err('Invalid ID token signature',401);
  return {email:email(c.email),sub:c.sub,auth_time:c.auth_time};
 }catch(e){if(e.status)throw e;throw err('Google login required',401)}
}
async function actor(request,env,identityOnly=false){
 const projectId=config(env),db=env.DB;
 const token=request.headers.get('Authorization')?.match(/^Bearer ([\w.-]+)$/i)?.[1];
 const a=await validateFirebase(token,projectId);
 // Bootstrap is permitted ONLY for the one exact environment-specified email,
 // and only after verified human Google authentication. The DB prevents a second owner.
 if(identityOnly&&a.email===email(env.ADMIN_EMAIL)){
  await p(db,"INSERT INTO profiles(id,email,full_name,role,access_subject) SELECT ?,?,'Namuun','super_admin',? WHERE NOT EXISTS(SELECT 1 FROM profiles WHERE role='super_admin') ON CONFLICT(email) DO NOTHING",id(),a.email,a.sub).run();
 }
 let profile=await one(db,'SELECT id,email,full_name,role,is_active,access_subject FROM profiles WHERE email=? COLLATE NOCASE',a.email);
 if(!profile||!profile.is_active||profile.access_subject&&profile.access_subject!==a.sub)throw err('Staff access not authorized',403);
 if(!profile.access_subject){
  if(!identityOnly)throw err('Claim staff access first',403);
  await p(db,'UPDATE profiles SET access_subject=?,updated_at=? WHERE id=? AND access_subject IS NULL AND is_active=1',a.sub,now(),profile.id).run();
  profile=await one(db,'SELECT id,email,full_name,role,is_active,access_subject FROM profiles WHERE id=?',profile.id);
  if(!profile||!profile.is_active||profile.access_subject!==a.sub)throw err('Staff access not authorized',403);
 }
 return {...profile,firebase_uid:a.sub,firebase_auth_time:a.auth_time};
}

// Independent app-level RFC6238 TOTP. Firebase supplies identity only; no native
// Firebase MFA claim is treated as a substitute for this deterministic gate.
// The separate master secret supplies domain-separated keys through HKDF.
const MFA_WINDOW_MS=10*60*1000,MFA_ATTEMPT_LIMIT=5,MFA_SESSION_MS=30*60*1000;
const encBytes=s=>new TextEncoder().encode(s);
const hex=a=>Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,'0')).join('');
const b64u=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_');
const randomBytes=n=>crypto.getRandomValues(new Uint8Array(n));
const shaHex=async a=>hex(await crypto.subtle.digest('SHA-256',a));
export function base32Encode(bytes){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let buf=0,bits=0,out='';
 for(const v of bytes){buf=(buf<<8)|v;bits+=8;while(bits>=5){bits-=5;out+=alphabet[(buf>>bits)&31]}}
 if(bits)out+=alphabet[(buf<<(5-bits))&31];return out;
}
function secretConfigured(env){
 const v=env.MFA_MASTER_SECRET;
 if(typeof v!=='string'||! /^[0-9a-f]{64}$/i.test(v)||/^([0-9a-f])\1{63}$/i.test(v))throw err('MFA not configured',503);
 return Uint8Array.from(v.match(/../g),x=>parseInt(x,16));
}
async function mfaKeys(env){
 const raw=secretConfigured(env),k=await crypto.subtle.importKey('raw',raw,'HKDF',false,['deriveKey']);
 const derive=(info,alg,usage)=>crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:encBytes('namuun-mfa-v1'),info:encBytes(info)},k,alg,false,usage);
 return {aes:await derive('factor-aes-gcm',{name:'AES-GCM',length:256},['encrypt','decrypt']),sign:await derive('session-hmac-sha256',{name:'HMAC',hash:'SHA-256',length:256},['sign','verify'])};
}
function factorAAD(a){return encBytes('namuun-factor-v1|'+a.id+'|'+a.firebase_uid)}
async function encryptFactor(keys,a,secret){
 const iv=randomBytes(12);
 const out=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:factorAAD(a),tagLength:128},keys.aes,secret);
 return {iv_b64:b64u(iv),ciphertext_b64:b64u(out)};
}
async function decryptFactor(keys,a,stored){
 try{
  const b=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(stored.iv_b64),additionalData:factorAAD(a),tagLength:128},keys.aes,b64(stored.ciphertext_b64)));
  if(b.length!==20)throw Error();return b;
 }catch{throw err('Authenticator unavailable; contact administrator',503)}
}
export async function totpCode(secret,step){
 if(!Number.isSafeInteger(step)||step<0)throw Error('invalid step');
 const ctr=new Uint8Array(8);new DataView(ctr.buffer).setBigUint64(0,BigInt(step));
 const key=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-1'},false,['sign']);
 const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,ctr)),offset=mac[mac.length-1]&15;
 const value=((mac[offset]&127)<<24)|(mac[offset+1]<<16)|(mac[offset+2]<<8)|mac[offset+3];
 return (value%1000000).toString().padStart(6,'0');
}
function ctCode(a,b){let diff=a.length^b.length;for(let i=0;i<6;i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return diff===0}
async function matchStep(secret,code,last,ms){
 const current=Math.floor(ms/30000),steps=[current-1,current,current+1],codes=await Promise.all(steps.map(s=>totpCode(secret,s)));
 let accepted=-1;
 for(let i=0;i<steps.length;i++){const eq=ctCode(codes[i],code);if(eq&&steps[i]>last&&steps[i]>accepted)accepted=steps[i]}
 return accepted;
}
const signedSessionText=r=>encBytes(['namuun-session-v1',r.session_hash,r.profile_id,r.firebase_uid,r.auth_time,r.issued_at_ms,r.expires_at_ms].join('|'));
async function verifiedMfaSession(db,a,token,keys){
 if(typeof token!=='string'||!/^v1\.[\w-]{43}\.[\w-]{43}$/.test(token))return null;
 const [,nonce,sig]=token.split('.'),session_hash=await shaHex(b64(nonce));
 const row=await one(db,'SELECT * FROM mfa_sessions WHERE session_hash=? AND profile_id=? AND firebase_uid=? AND auth_time=? AND revoked_at_ms IS NULL AND expires_at_ms>? AND EXISTS(SELECT 1 FROM mfa_factors f WHERE f.profile_id=mfa_sessions.profile_id AND f.firebase_uid=mfa_sessions.firebase_uid AND f.state=\'active\')',session_hash,a.id,a.firebase_uid,a.firebase_auth_time,Date.now());
 if(!row)return null;
 if(!await crypto.subtle.verify('HMAC',keys.sign,b64(sig),signedSessionText(row)))return null;
 return row;
}
// Google-only mode: the same server-side revocable session, issued automatically
// after verified Google identity and staff allowlist validation. No factor secret
// is requested or read. Distinct token prefix and MAC domain prevent cross-mode use.
const GOOGLE_SESSION_MS=8*60*60*1000;
const signedGoogleSessionText=r=>encBytes(['namuun-google-session-v1',r.session_hash,r.profile_id,r.firebase_uid,r.auth_time,r.issued_at_ms,r.expires_at_ms].join('|'));
async function verifiedGoogleSession(db,a,token,keys){
 if(typeof token!=='string'||!/^g1\.[\w-]{43}\.[\w-]{43}$/.test(token))return null;
 const [,nonce,sig]=token.split('.'),hash=await shaHex(b64(nonce));
 const row=await one(db,'SELECT * FROM mfa_sessions WHERE session_hash=? AND profile_id=? AND firebase_uid=? AND auth_time=? AND revoked_at_ms IS NULL AND expires_at_ms>?',hash,a.id,a.firebase_uid,a.firebase_auth_time,Date.now());
 if(!row||!await crypto.subtle.verify('HMAC',keys.sign,b64(sig),signedGoogleSessionText(row)))return null;
 return row;
}
async function startGoogleSession(db,a,keys){
 const ts=Date.now(),expires=Math.min(ts+GOOGLE_SESSION_MS,(a.firebase_auth_time+43200)*1000);
 if(expires<=ts)throw err('Sign in with Google again',401);
 const raw=randomBytes(32),nonce=b64u(raw),session_hash=await shaHex(raw);raw.fill(0);
 const row={session_hash,profile_id:a.id,firebase_uid:a.firebase_uid,auth_time:a.firebase_auth_time,issued_at_ms:ts,expires_at_ms:expires};
 const mac=b64u(await crypto.subtle.sign('HMAC',keys.sign,signedGoogleSessionText(row)));
 await actorBatch(db,a,[
  p(db,'INSERT INTO mfa_sessions(session_hash,profile_id,firebase_uid,auth_time,issued_at_ms,expires_at_ms) VALUES(?,?,?,?,?,?)',row.session_hash,row.profile_id,row.firebase_uid,row.auth_time,row.issued_at_ms,row.expires_at_ms),
  p(db,'UPDATE mfa_sessions SET revoked_at_ms=? WHERE profile_id=? AND session_hash<>? AND revoked_at_ms IS NULL',ts,a.id,session_hash),
  audit(db,a,'google_session_started',a.id),
  p(db,'DELETE FROM mfa_sessions WHERE profile_id=? AND expires_at_ms<?',a.id,ts-86400000)]);
 return {session_token:'g1.'+nonce+'.'+mac,expires_at:new Date(expires).toISOString()};
}
function googleProfile(a,session){
 return {id:a.id,full_name:a.full_name,role:a.role,is_active:!!a.is_active,auth_method:'google',mfa_required:!session,session_required:!session};
}
async function mfaProfile(db,a,session){
 const factor=await one(db,'SELECT state FROM mfa_factors WHERE profile_id=? AND firebase_uid=?',a.id,a.firebase_uid);
 return {id:a.id,full_name:a.full_name,role:a.role,is_active:!!a.is_active,mfa_required:!session,mfa_enrolled:factor?.state==='active',mfa_pending:factor?.state==='pending'};
}
async function mfaBegin(db,a,keys){
 const secret=randomBytes(20);
 try{
  const stored=await encryptFactor(keys,a,secret);
  const r=await actorBatch(db,a,[
   p(db,"INSERT INTO mfa_factors(profile_id,firebase_uid,state,iv_b64,ciphertext_b64,created_at_ms)VALUES(?,?,'pending',?,?,?) ON CONFLICT(profile_id) DO NOTHING",a.id,a.firebase_uid,stored.iv_b64,stored.ciphertext_b64,Date.now()),
   p(db,"INSERT INTO staff_audit(actor_id,event_type,target_id) SELECT ?,'mfa_enrollment_started',? WHERE changes()>0",a.id,a.id)]);
  if(!r[1]?.meta?.changes)throw err('Authenticator already issued; enter its code or contact administrator',409);
  return {secret:base32Encode(secret),issuer:'Namuun',account:a.email};
 }finally{secret.fill(0)}
}
async function mfaConfirmOrVerify(db,a,keys,code,action){
 const requiredState=action==='mfa_confirm'?'pending':'active',ts=Date.now(),threshold=ts-MFA_WINDOW_MS;
 const existing=await one(db,'SELECT state FROM mfa_factors WHERE profile_id=? AND firebase_uid=?',a.id,a.firebase_uid);
 if(existing?.state!==requiredState)throw err(requiredState==='pending'?'Pending authenticator enrollment required':'Authenticator enrollment required',409);
 // Consume one durable attempt before any secret decryption or TOTP comparison.
 // Atomic SQL window means concurrent requests cannot bypass rate limit.
 const f=await one(db,"UPDATE mfa_factors SET attempt_count=CASE WHEN attempt_window_ms<=? THEN 1 ELSE attempt_count+1 END,attempt_window_ms=CASE WHEN attempt_window_ms<=? THEN ? ELSE attempt_window_ms END WHERE profile_id=? AND firebase_uid=? AND state=? AND (attempt_window_ms<=? OR attempt_count<?) AND EXISTS(SELECT 1 FROM profiles WHERE id=? AND is_active=1 AND access_subject=?) RETURNING *",threshold,threshold,ts,a.id,a.firebase_uid,requiredState,threshold,MFA_ATTEMPT_LIMIT,a.id,a.firebase_uid);
 if(!f)throw err('Too many code attempts; wait 10 minutes',429);
 if(typeof code!=='string'||! /^\d{6}$/.test(code))throw err('Invalid or recently used code',403);
 const secret=await decryptFactor(keys,a,f);
 let step;try{step=await matchStep(secret,code,f.last_step,ts)}finally{secret.fill(0)}
 if(step<0)throw err('Invalid or recently used code',403);
 const raw=randomBytes(32),nonce=b64u(raw),session_hash=await shaHex(raw);raw.fill(0);
 const expires=Math.min(ts+MFA_SESSION_MS,(a.firebase_auth_time+43200)*1000);
 if(expires<=ts)throw err('Sign in with Google again',401);
 const session={session_hash,profile_id:a.id,firebase_uid:a.firebase_uid,auth_time:a.firebase_auth_time,issued_at_ms:ts,expires_at_ms:expires};
 const signature=b64u(await crypto.subtle.sign('HMAC',keys.sign,signedSessionText(session)));
 // Consume the accepted step exactly once and issue a session in the same D1
 // batch. A concurrent/replayed step updates zero rows, therefore issues no session.
 const rs=await actorBatch(db,a,[
  p(db,"UPDATE mfa_factors SET state='active',confirmed_at_ms=COALESCE(confirmed_at_ms,?),last_step=?,attempt_count=0,attempt_window_ms=? WHERE profile_id=? AND firebase_uid=? AND state=? AND last_step<?",ts,step,ts,a.id,a.firebase_uid,requiredState,step),
  p(db,'INSERT INTO mfa_sessions(session_hash,profile_id,firebase_uid,auth_time,issued_at_ms,expires_at_ms) SELECT ?,?,?,?,?,? WHERE changes()>0',session.session_hash,session.profile_id,session.firebase_uid,session.auth_time,session.issued_at_ms,session.expires_at_ms),
  p(db,'UPDATE mfa_sessions SET revoked_at_ms=? WHERE profile_id=? AND session_hash<>? AND revoked_at_ms IS NULL AND EXISTS(SELECT 1 FROM mfa_sessions WHERE session_hash=? AND profile_id=?)',ts,a.id,session_hash,session_hash,a.id),
  p(db,"INSERT INTO staff_audit(actor_id,event_type,target_id) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM mfa_sessions WHERE session_hash=? AND profile_id=?)",a.id,action==='mfa_confirm'?'mfa_enrolled':'mfa_verified',a.id,session_hash,a.id),
  // Prune old expired records for this user. Audit records never contain key material.
  p(db,'DELETE FROM mfa_sessions WHERE profile_id=? AND expires_at_ms<?',a.id,ts-86400000)
 ]);
 if(!rs[1]?.meta?.changes||!rs[2]?.meta?.changes)throw err('Invalid or recently used code',403);
 return {mfa_token:'v1.'+nonce+'.'+signature,expires_at:new Date(expires).toISOString()};
}
async function mfaLogout(db,a,session){
 if(!session)throw err('MFA required',403);
 await actorBatch(db,a,[
  p(db,'UPDATE mfa_sessions SET revoked_at_ms=? WHERE session_hash=? AND profile_id=? AND revoked_at_ms IS NULL',Date.now(),session.session_hash,a.id),
  audit(db,a,'mfa_logout',a.id)
 ]);
 return {revoked:true};
}

async function assigned(db,a,q){if(isAdmin(a))return;if(!await one(db,'SELECT 1 FROM psychologists WHERE id=? AND profile_id=?',q,a.id))throw err('Not assigned',403)}
async function actorBatch(db,a,ops,guardQ=null){
 const k=id(),l=id(),stmts=[p(db,"INSERT INTO mutation_guard(id,actor_id,actor_role,guard_type)VALUES(?,?,?,'actor')",k,a.id,a.role),...ops];
 if(guardQ)stmts.push(p(db,"INSERT INTO mutation_guard(id,psychologist_id,guard_type)VALUES(?,?,'schedule')",l,guardQ),p(db,'DELETE FROM mutation_guard WHERE id=?',l));
 stmts.push(p(db,'DELETE FROM mutation_guard WHERE id=?',k));return db.batch(stmts);
}
const audit=(db,a,event,target)=>p(db,'INSERT INTO staff_audit(actor_id,event_type,target_id)VALUES(?,?,?)',a.id,event,target);
const settings={
 profiles:['id','email','full_name','role','is_active','created_at','updated_at'],
 psychologists:['id','profile_id','email','display_name','specialties','bio','photo_url','is_available','created_at'],
 services:['id','name','description','duration_minutes','price','is_active','created_at'],
 psychologist_services:['psychologist_id','service_id'],
 working_hours:['id','psychologist_id','weekday','start_time','end_time','is_active'],
 availability_exceptions:['id','psychologist_id','start_at','end_at','reason'],
 clients:['id','full_name','phone','email','created_at','updated_at'],
 bookings:['id','client_id','psychologist_id','service_id','start_at','end_at','status','hold_expires_at','source','mode','timezone','location','booking_email','price_snapshot','created_at','updated_at'],
 booking_events:['id','booking_id','actor_id','event_type','description','created_at'],
 notification_jobs:['id','booking_id','recipient','type','status','scheduled_at','sent_at','error_message','created_at'],
 website_requests:['id','full_name','phone','email','mode','timezone','location','service_name','requested_start_at','status','assigned_booking_id','created_at','updated_at']
};
function scope(table,a){
 const fresh='EXISTS(SELECT 1 FROM profiles me WHERE me.id=? AND me.is_active=1 AND me.role=?)',args=[a.id,a.role];
 if(isAdmin(a)) return [fresh,args];
 const own='SELECT id FROM psychologists WHERE profile_id=?';
 const cond={
  profiles:'t.id=?',psychologists:'t.profile_id=?',
  services:'t.is_active=1',psychologist_services:'t.psychologist_id IN ('+own+')',working_hours:'t.psychologist_id IN ('+own+')',
  availability_exceptions:'t.psychologist_id IN ('+own+')',
  bookings:'t.psychologist_id IN ('+own+')',
  clients:'EXISTS(SELECT 1 FROM bookings b WHERE b.client_id=t.id AND b.psychologist_id IN ('+own+'))',
  booking_events:'EXISTS(SELECT 1 FROM bookings b WHERE b.id=t.booking_id AND b.psychologist_id IN ('+own+'))',
  notification_jobs:'0=1'
 }[table];
 if(cond.includes('?'))args.push(a.id);return [fresh+' AND '+cond,args];
}
function rowShape(table,r){if(!r)throw err('Record not available',404);
 if(r.specialties!==undefined){try{r.specialties=JSON.parse(r.specialties)}catch{r.specialties=[]}}
 for(const field of ['is_active','is_available'])if(field in r)r[field]=!!r[field];
 if(table==='bookings'){
  r.clients={full_name:r._client_name,phone:r._client_phone,email:r._client_email};r.services={name:r._service_name};r.psychologists={display_name:r._psychologist_name};
  for(const k of Object.keys(r))if(k.startsWith('_'))delete r[k];
 }
 return r;
}
async function query(db,a,payload){
 const table=payload.table;if(typeof table!=='string'||!Object.hasOwn(settings,table))throw err('Unknown table');
 if(table==='website_requests')admin(a);
 let [where,values]=scope(table,a);
 const filters=payload.filters??[];if(!Array.isArray(filters)||filters.length>25)throw err('Invalid filters');
 for(const f of filters){
  const col=f.column||f.field,op=f.op||f.operator||'eq',v=f.value;
  if(!settings[table].includes(col))throw err('Unsupported filter');
  if(op==='in'){if(!Array.isArray(v)||!v.length||v.length>100)throw err('Invalid filter value');where+=' AND t.'+col+' IN ('+v.map(()=>'?').join(',')+')';values.push(...v.map(x=>typeof x==='boolean'?Number(x):x));}
  else if(v===null&&(op==='eq'||op==='neq'))where+=' AND t.'+col+(op==='eq'?' IS NULL':' IS NOT NULL');
  else {const ops={eq:'=',neq:'<>',gte:'>=',gt:'>',lte:'<=',lt:'<'};const operator=Object.hasOwn(ops,op)?ops[op]:null;if(!operator||typeof v==='object'||v===undefined)throw err('Unsupported filter');where+=' AND t.'+col+operator+'?';values.push(typeof v==='boolean'?Number(v):v)}
 }
 const order=payload.order?(Array.isArray(payload.order)?payload.order:[payload.order]):[];
 let ordering='';if(order.length>3)throw err('Invalid order');
 if(order.length){ordering=' ORDER BY '+order.map(o=>{const col=o.column||o.field;if(!settings[table].includes(col))throw err('Unsupported order');return 't.'+col+(o.ascending===false?' DESC':' ASC')}).join(',');}
 const count=payload.count==='exact'||payload.count===true?Number((await one(db,'SELECT COUNT(*) AS n FROM '+table+' t WHERE '+where,...values))?.n||0):null;
 if(payload.head)return {data:null,count,error:null};
 const rawLimit=payload.limit??100;if(!Number.isInteger(Number(rawLimit)))throw err('Invalid limit');const limit=Math.max(1,Math.min(1000,Number(rawLimit)));
 let fields=settings[table].map(x=>'t.'+x).join(','),joins='';
 if(table==='bookings'){
  fields+=',c.full_name AS _client_name,c.phone AS _client_phone,c.email AS _client_email,s.name AS _service_name,ps.display_name AS _psychologist_name';
  joins=' JOIN clients c ON c.id=t.client_id JOIN services s ON s.id=t.service_id JOIN psychologists ps ON ps.id=t.psychologist_id';
 }
 const rows=(await all(db,'SELECT '+fields+' FROM '+table+' t'+joins+' WHERE '+where+ordering+' LIMIT ?',...values,limit)).map(r=>rowShape(table,r));
 let data=rows;
 if(payload.single==='maybe'||payload.maybeSingle){if(rows.length>1)throw err('Multiple matching rows');data=rows[0]??null;}
 else if(payload.single===true||payload.single==='single'){if(rows.length!==1)throw err('Expected one matching record',404);data=rows[0]}
 return {data,count,error:null};
}
function bookingContext(payload,base={}){
 const mode=payload.mode??base.mode??'onsite';if(!['onsite','online'].includes(mode))throw err('Invalid mode');
 const timezone=payload.timezone??base.timezone??'Asia/Ulaanbaatar';
 try{new Intl.DateTimeFormat('en',{timeZone:timezone})}catch{throw err('Invalid IANA timezone')}
 const loc=mode==='online'?str(payload.location??base.location??'',160,1):null;
 const e=Object.hasOwn(payload,'email')?optEmail(payload.email):optEmail(base.booking_email??null);
 if(mode==='online'&&!e)throw err('Online booking requires email');return {mode,timezone,location:loc,booking_email:e};
}
function future(start){if(+new Date(start)<Date.now()-60000||+new Date(start)>Date.now()+366*86400000)throw err('Time outside booking window')}
async function bookingManage(db,a,action,x){
 if(action==='create'){
  const q=uuid(x.psychologist_id),sid=uuid(x.service_id);await assigned(db,a,q);
  const s=await one(db,'SELECT * FROM services WHERE id=? AND is_active=1',sid);if(!s)throw err('Service unavailable');
  const start=time(x.start_at);future(start);const end=addMinutes(start,s.duration_minutes);
  let c=x.client_id?uuid(x.client_id):id(),existing=null,ops=[];
  if(x.client_id){existing=await one(db,'SELECT c.* FROM clients c WHERE c.id=? AND (?=1 OR EXISTS(SELECT 1 FROM bookings b JOIN psychologists p ON p.id=b.psychologist_id WHERE b.client_id=c.id AND p.profile_id=?))',c,Number(isAdmin(a)),a.id);if(!existing)throw err('Client not assigned',403);}
  const ctx=bookingContext(x,{booking_email:existing?.email??null});
  if(!existing)ops.push(p(db,'INSERT INTO clients(id,full_name,phone,email)VALUES(?,?,?,?)',c,str(x.full_name,120,1),str(x.phone,40,6),ctx.booking_email));
  const st=x.status??'confirmed';if(!['pending','confirmed'].includes(st))throw err('Invalid status');
  const bid=id();
  ops.push(p(db,'INSERT INTO bookings(id,client_id,psychologist_id,service_id,start_at,end_at,status,hold_expires_at,source,mode,timezone,location,booking_email,price_snapshot,updated_by)VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',bid,c,q,sid,start,end,st,st==='pending'?addMinutes(now(),120):null,'admin',ctx.mode,ctx.timezone,ctx.location,ctx.booking_email,s.price,a.id));
  ops.push(audit(db,a,'booking_create',bid));await actorBatch(db,a,ops);return (await query(db,a,{table:'bookings',filters:[{column:'id',op:'eq',value:bid}],single:true})).data;
 }
 if(!['reschedule','confirm','cancel','complete'].includes(action))throw err('Unknown booking action');
 const bid=uuid(x.id);const b=await one(db,'SELECT * FROM bookings WHERE id=?',bid);if(!b)throw err('Booking not found',404);await assigned(db,a,b.psychologist_id);
 if(!['pending','confirmed'].includes(b.status))throw err('Booking no longer editable',409);
 if(['confirm','reschedule'].includes(action)&&b.status==='pending'&&b.hold_expires_at&&b.hold_expires_at<=now())throw err('Booking hold expired',409);
 let sql,params,status=b.status,newQ=b.psychologist_id;
 if(action==='reschedule'){
  const q=x.psychologist_id?uuid(x.psychologist_id):b.psychologist_id,sid=x.service_id?uuid(x.service_id):b.service_id;
  await assigned(db,a,q);newQ=q;
  const s=await one(db,'SELECT * FROM services WHERE id=? AND is_active=1',sid);if(!s)throw err('Service unavailable');
  const start=x.start_at?time(x.start_at):b.start_at;future(start);const end=addMinutes(start,s.duration_minutes),ctx=bookingContext(x,b);
  sql='UPDATE bookings SET psychologist_id=?,service_id=?,start_at=?,end_at=?,mode=?,timezone=?,location=?,booking_email=?,price_snapshot=?,updated_by=?,updated_at=?';
  params=[q,sid,start,end,ctx.mode,ctx.timezone,ctx.location,ctx.booking_email,sid===b.service_id?b.price_snapshot:s.price,a.id,now()];
 }else{
  if(action==='confirm'&&(b.status!=='pending'||b.start_at<now()))throw err('Only future pending bookings can confirm',409);
  if(action==='complete'&&(b.status!=='confirmed'||b.start_at>now()))throw err('Only started confirmed bookings can complete',409);
  status={confirm:'confirmed',cancel:'cancelled',complete:'completed'}[action];
  sql='UPDATE bookings SET status=?,hold_expires_at=NULL,updated_by=?,updated_at=?';params=[status,a.id,now()];
 }
 sql+=' WHERE id=? AND status=? AND updated_at=? AND psychologist_id=? AND (?=1 OR EXISTS(SELECT 1 FROM psychologists WHERE id=? AND profile_id=?))';
 params.push(bid,b.status,b.updated_at,b.psychologist_id,Number(isAdmin(a)),newQ,a.id);
 const results=await actorBatch(db,a,[p(db,sql,...params)]);if(!results[1]?.meta?.changes)throw err('Booking changed; reload and retry',409);
 return (await query(db,a,{table:'bookings',filters:[{column:'id',op:'eq',value:bid}],single:true})).data;
}

async function psychologistManage(db,a,action,x){
 if(['save','disable','enable','set_services'].includes(action))admin(a);
 let q=x.id?uuid(x.id):null,old=q?await one(db,'SELECT * FROM psychologists WHERE id=?',q):null;
 if(q&&!old)throw err('Psychologist not found',404);if(q)await assigned(db,a,q);
 if(!q&&action!=='save')throw err('Psychologist id required');
 let ops=[],guard=null,exceptionId=null;
 if(action==='save'){
  const name=str(x.display_name??old?.display_name??'',120,1),e=Object.hasOwn(x,'email')?optEmail(x.email):old?.email??null;
  const bio=str(x.bio??old?.bio??'',2000),photo=x.photo_url===undefined?old?.photo_url??null:x.photo_url||null;
  if(photo&&(typeof photo!=='string'||photo.length>1000||!/^https:\/\/[^\s]+$/.test(photo)))throw err('Photo URL must be HTTPS');
  let specialties=x.specialties??JSON.parse(old?.specialties||'[]');if(!Array.isArray(specialties)||specialties.length>20)throw err('Invalid specialties');specialties=specialties.map(s=>str(s,120,1));
  const linked=e?await one(db,"SELECT id FROM profiles WHERE email=? COLLATE NOCASE AND role='psychologist' AND is_active=1",e):null;
  if(old?.profile_id&&e!==old.email)throw err('Linked practitioner email cannot be reassigned');
  const available=x.is_available===undefined?old?.is_available??1:Number(bool(x.is_available));
  if(q)ops.push(p(db,'UPDATE psychologists SET display_name=?,email=?,bio=?,photo_url=?,specialties=?,profile_id=COALESCE(profile_id,?),is_available=? WHERE id=?',name,e,bio,photo,JSON.stringify(specialties),linked?.id??null,available,q));
  else {q=id();ops.push(p(db,'INSERT INTO psychologists(id,display_name,email,bio,photo_url,specialties,profile_id,is_available)VALUES(?,?,?,?,?,?,?,?)',q,name,e,bio,photo,JSON.stringify(specialties),linked?.id??null,available));}
 }else if(action==='disable'||action==='enable'){
  ops.push(p(db,'UPDATE psychologists SET is_available=? WHERE id=?',Number(action==='enable'),q));
 }else if(action==='set_hours'){
  if(!Array.isArray(x.hours)||x.hours.length>35)throw err('Invalid working hours');guard=q;
  ops.push(p(db,'DELETE FROM working_hours WHERE psychologist_id=?',q));
  for(const h of x.hours){
   const day=Number(h.weekday),s=h.start_time?.slice(0,5),e=h.end_time?.slice(0,5);
   if(!Number.isInteger(day)||day<0||day>6||!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(e)||s>=e)throw err('Invalid working hours');
   ops.push(p(db,'INSERT INTO working_hours(id,psychologist_id,weekday,start_time,end_time,is_active)VALUES(?,?,?,?,?,?)',id(),q,day,s,e,h.is_active===undefined?1:Number(bool(h.is_active))));
  }
 }else if(action==='add_exception'){
  const s=time(x.start_at),e=time(x.end_at);if(s>=e||+new Date(e)-+new Date(s)>366*86400000)throw err('Invalid blocked time');
  exceptionId=id();ops.push(p(db,'INSERT INTO availability_exceptions(id,psychologist_id,start_at,end_at,reason)VALUES(?,?,?,?,?)',exceptionId,q,s,e,str(x.reason??'',200)));
 }else if(action==='remove_exception'){
  exceptionId=uuid(x.exception_id);if(!await one(db,'SELECT id FROM availability_exceptions WHERE id=? AND psychologist_id=?',exceptionId,q))throw err('Exception not found',404);
  ops.push(p(db,'DELETE FROM availability_exceptions WHERE id=? AND psychologist_id=?',exceptionId,q));
 }else if(action==='set_services'){
  if(!Array.isArray(x.service_ids)||x.service_ids.length>50)throw err('Invalid service assignment');guard=q;
  ops.push(p(db,'DELETE FROM psychologist_services WHERE psychologist_id=?',q));
  for(const sid of [...new Set(x.service_ids.map(uuid))]){
   if(!await one(db,'SELECT id FROM services WHERE id=? AND is_active=1',sid))throw err('Service unavailable');
   ops.push(p(db,'INSERT INTO psychologist_services(psychologist_id,service_id)VALUES(?,?)',q,sid));
  }
 }else throw err('Unknown practitioner action');
 ops.push(audit(db,a,'psychologist_'+action,q));await actorBatch(db,a,ops,guard);return {id:q,exception_id:exceptionId}
}
async function staffAccessManage(db,a,args){
 owner(a);const action=args.p_action,e=email(args.p_email);
 let target=await one(db,'SELECT id,email,full_name,role,is_active,created_at FROM profiles WHERE email=? COLLATE NOCASE',e);
 let ops=[],q;
 if(action==='add'){
  if(target)throw err('Staff record already exists',409);
  if(!['admin','psychologist'].includes(args.p_role))throw err('Invalid staff role');
  const n=str(args.p_full_name,120,1);q=id();ops.push(p(db,'INSERT INTO profiles(id,email,full_name,role)VALUES(?,?,?,?)',q,e,n,args.p_role));
  if(args.p_role==='psychologist')ops.push(p(db,'UPDATE psychologists SET profile_id=? WHERE email=? COLLATE NOCASE AND profile_id IS NULL',q,e));
 }else if(['enable','disable'].includes(action)){
  if(!target)throw err('Staff record not found',404);if(target.role==='super_admin'||target.id===a.id)throw err('Protected owner cannot be changed',403);
  q=target.id;ops.push(p(db,'UPDATE profiles SET is_active=?,updated_at=? WHERE id=? AND role<>\'super_admin\'',Number(action==='enable'),now(),q));
 }else throw err('Unknown staff action');
 ops.push(audit(db,a,'staff_'+action,q));await actorBatch(db,a,ops);
 return rowShape('profiles',await one(db,'SELECT id,email,full_name,role,is_active,created_at FROM profiles WHERE id=?',q));
}
async function workspaceRecordManage(db,a,action,x){
 admin(a);let q=x.id?uuid(x.id):id(),op;
 if(action==='client_save'){
  const n=str(x.full_name,120,1),phone=str(x.phone,40,6),e=optEmail(x.email);
  op=x.id?p(db,'UPDATE clients SET full_name=?,phone=?,email=?,updated_at=? WHERE id=?',n,phone,e,now(),q):p(db,'INSERT INTO clients(id,full_name,phone,email)VALUES(?,?,?,?)',q,n,phone,e);
 }else if(action==='service_save'){
  const n=str(x.name,120,1),d=str(x.description??'',2000),m=duration(x.duration_minutes),v=money(x.price),active=x.is_active===undefined?1:Number(bool(x.is_active));
  op=x.id?p(db,'UPDATE services SET name=?,description=?,duration_minutes=?,price=?,is_active=? WHERE id=?',n,d,m,v,active,q):p(db,'INSERT INTO services(id,name,description,duration_minutes,price,is_active)VALUES(?,?,?,?,?,?)',q,n,d,m,v,active);
 }else if(action==='notification_retry'){
  if(!x.id)throw err('Notification id required');op=p(db,"UPDATE notification_jobs SET status='queued',scheduled_at=?,error_message=NULL WHERE id=? AND status='failed' AND COALESCE(error_message,'')<>'Superseded'",now(),q);
 }else throw err('Invalid record action');
 const r=await actorBatch(db,a,[op,p(db,'INSERT INTO staff_audit(actor_id,event_type,target_id) SELECT ?,?,? WHERE changes()>0',a.id,action,q)]);if(!r[1]?.meta?.changes)throw err('Record unavailable or no longer eligible',404);return {id:q};
}

// Website requests are distinct from calendar bookings. Only an authenticated
// administrator with MFA can turn a pending request into an actual appointment.
async function websiteRequestManage(db,a,action,x){
 admin(a);
 if(!['assign','cancel'].includes(action))throw err('Unknown request action');
 const rid=uuid(x.id);
 const r=await one(db,'SELECT * FROM website_requests WHERE id=?',rid);
 if(!r)throw err('Website request not found',404);
 if(r.status!=='pending')throw err('Website request already decided',409);
 if(action==='cancel'){
  const rs=await actorBatch(db,a,[
   p(db,"UPDATE website_requests SET status='cancelled',updated_at=? WHERE id=? AND status='pending'",now(),rid),
   p(db,"INSERT INTO staff_audit(actor_id,event_type,target_id) SELECT ?,'website_request_cancelled',? WHERE changes()>0",a.id,rid)
  ]);
  if(!rs[1]?.meta?.changes)throw err('Website request changed; reload and retry',409);
  return {id:rid,status:'cancelled',assigned_booking_id:null};
 }
 const q=uuid(x.psychologist_id),sid=uuid(x.service_id);
 const s=await one(db,'SELECT * FROM services WHERE id=? AND is_active=1',sid);
 if(!s)throw err('Service unavailable',409);
 const start=time(x.start_at??r.requested_start_at);future(start);
 const end=addMinutes(start,s.duration_minutes),st=x.status??'pending';
 if(!['pending','confirmed'].includes(st))throw err('Invalid booking status');
 const c=id(),bid=id(),ts=now();
 // All dependent inserts, request decision and audit happen in one D1 batch.
 // Each conditional statement checks pending status again under the transaction.
 // The booking trigger enforces real service assignment, working hours, exceptions
 // and interval overlap; any conflict rolls back BOTH client and booking inserts.
 const rs=await actorBatch(db,a,[
  p(db,"INSERT INTO clients(id,full_name,phone,email) SELECT ?,full_name,phone,email FROM website_requests WHERE id=? AND status='pending'",c,rid),
  p(db,"INSERT INTO bookings(id,client_id,psychologist_id,service_id,start_at,end_at,status,hold_expires_at,source,mode,timezone,location,booking_email,price_snapshot,updated_by) SELECT ?,?,?,?,?,?,?,?,'website',mode,timezone,location,email,?,? FROM website_requests WHERE id=? AND status='pending' AND EXISTS(SELECT 1 FROM clients WHERE id=?)",bid,c,q,sid,start,end,st,st==='pending'?addMinutes(ts,120):null,s.price,a.id,rid,c),
  p(db,"UPDATE website_requests SET status='converted',assigned_booking_id=?,updated_at=? WHERE id=? AND status='pending' AND EXISTS(SELECT 1 FROM bookings WHERE id=? AND client_id=?)",bid,ts,rid,bid,c),
  p(db,"INSERT INTO staff_audit(actor_id,event_type,target_id) SELECT ?,'website_request_assigned',? WHERE changes()>0",a.id,rid),
  p(db,"INSERT INTO notification_jobs(booking_id,recipient,type) SELECT id,booking_email,'booking_confirmed' FROM bookings WHERE id=? AND status='confirmed' AND booking_email IS NOT NULL",bid)
 ]);
 if(!rs[3]?.meta?.changes)throw err('Website request changed; reload and retry',409);
 const booking=(await query(db,a,{table:'bookings',filters:[{column:'id',op:'eq',value:bid}],single:true})).data;
 return {id:rid,status:'converted',assigned_booking_id:bid,booking};
}

async function rpc(db,a,payload){
 const name=payload.name,args=asObj(payload.args),action=args.p_action,x=asObj(args.p_payload);
 switch(name){
  case 'claim_staff_access':throw err('Identity endpoint must be handled before private data',403);
  case 'staff_access_manage':return staffAccessManage(db,a,args);
  case 'staff_access_list':owner(a);return (await all(db,'SELECT id,email,full_name,role,is_active,created_at FROM profiles WHERE EXISTS(SELECT 1 FROM profiles WHERE id=? AND is_active=1 AND role=\'super_admin\') ORDER BY created_at',a.id)).map(r=>rowShape('profiles',r));
  case 'staff_audit_list':owner(a);return all(db,'SELECT * FROM staff_audit WHERE EXISTS(SELECT 1 FROM profiles WHERE id=? AND is_active=1 AND role=\'super_admin\') ORDER BY created_at DESC LIMIT 500',a.id);
  case 'booking_manage':return bookingManage(db,a,action,x);
  case 'website_request_manage':return websiteRequestManage(db,a,action,x);
  case 'psychologist_manage':return psychologistManage(db,a,action,x);
  case 'workspace_record_manage':return workspaceRecordManage(db,a,action,x);
  default:throw err('Unknown RPC',404);
 }
}
const equalSecret=async(a,b)=>{
 if(typeof a!=='string'||typeof b!=='string'||b.length<32||a.length>4096)return false;
 const enc=new TextEncoder(),[x,y]=await Promise.all([crypto.subtle.digest('SHA-256',enc.encode(a)),crypto.subtle.digest('SHA-256',enc.encode(b))]);let d=0;
 for(let i=0;i<32;i++)d|=new Uint8Array(x)[i]^new Uint8Array(y)[i];return d===0;
};
async function intake(db,x){
 const k=str(x.request_key,120,16);if(!/^[\w-]+$/.test(k))throw err('Missing request identity');
 const receipt=(row,duplicate)=>({id:row.id,status:row.status,requested_start_at:row.requested_start_at,start_at:row.requested_start_at,duplicate,appointment_confirmed:false});
 let existing=await one(db,'SELECT id,status,requested_start_at FROM website_requests WHERE request_key=?',k);
 if(existing)return receipt(existing,true);
 // Preserve idempotency for any appointments received by the old direct-intake
 // endpoint, but never imply that receipt of a new request confirms an appointment.
 const legacy=await one(db,'SELECT id,start_at FROM bookings WHERE request_key=?',k);
 if(legacy)return receipt({id:legacy.id,status:'converted',requested_start_at:legacy.start_at},true);
 let name=typeof x.service_name==='string'?x.service_name:null;
 if(!name&&x.service_id){const s=await one(db,'SELECT name FROM services WHERE id=?',uuid(x.service_id));name=s?.name??null;}
 name=str(name,120,1);
 const start=time(x.start_at??x.requested_start_at);future(start);
 const ctx=bookingContext(x),n=str(x.full_name,120,1),phone=str(x.phone,40,6),rid=id();
 // No service, psychologist, working hour or appointment is required to store a
 // request. Store contact/appointment-request metadata only; ignore extra form data.
 const results=await db.batch([
  p(db,"INSERT INTO website_requests(id,request_key,full_name,phone,email,mode,timezone,location,service_name,requested_start_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(request_key) DO NOTHING",rid,k,n,phone,ctx.booking_email,ctx.mode,ctx.timezone,ctx.location,name,start),
  p(db,"INSERT INTO staff_audit(event_type,target_id) SELECT 'website_request_received',? WHERE changes()>0",rid)
 ]);
 existing=await one(db,'SELECT id,status,requested_start_at FROM website_requests WHERE request_key=?',k);
 if(!existing)throw err('Request receipt unavailable',503);
 return receipt(existing,!results[0]?.meta?.changes);
}
const ORIGIN='https://namuun.site';
const cors=(response,origin)=>{if(origin!==ORIGIN)return response;const h=new Headers(response.headers);h.set('Access-Control-Allow-Origin',ORIGIN);h.set('Vary','Origin');return new Response(response.body,{status:response.status,headers:h})};
async function body(request){
 if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json'))throw err('JSON required',415);
 if(Number(request.headers.get('content-length')||'0')>65536)throw err('Request too large',413);
 const reader=request.body?.getReader();if(!reader)throw err('JSON required',400);let chunks=[],length=0;
 while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>65536){await reader.cancel();throw err('Request too large',413)}chunks.push(value)}
 let bytes=new Uint8Array(length),o=0;for(const c of chunks){bytes.set(c,o);o+=c.length}
 try {const payload=JSON.parse(new TextDecoder().decode(bytes));if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error();return payload}catch{throw err('Invalid JSON')}
}
function sanitizedError(e){
 if(String(e?.message).includes('website_request_rate_limit'))return {message:'Too many booking requests',status:429};
 if(e.status)return {message:e.message,status:e.status};
 const known=['request_already_decided','booking_overlap','outside_working_hours','blocked_time','service_or_psychologist_unavailable','exception_conflicts_with_booking','working_hours_overlap','future_bookings_exist','schedule_conflicts_with_booking','staff_disabled','protected_owner'];
 const msg=known.find(k=>String(e?.message).includes(k));if(msg)return {message:msg,status:msg==='staff_disabled'||msg==='protected_owner'?403:409};
 if(/UNIQUE constraint failed/.test(String(e?.message)))return {message:'Record already exists',status:409};
 return {message:'Database request failed',status:500};
}
export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname.replace(/^\/admin(?=\/api\/)/,'');
  const origin=request.headers.get('Origin');
  if(origin&&origin!==ORIGIN)return json({data:null,error:{message:'Origin denied'}},403);
  if(request.method==='OPTIONS'&&(path==='/api/query'||path==='/api/rpc')&&origin===ORIGIN)return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, content-type, x-namuun-mfa','Access-Control-Max-Age':'600','Vary':'Origin'}});
  if(request.method!=='POST')return cors(json({data:null,error:{message:'Method not allowed'}},405),origin);
  if(!['/api/query','/api/rpc','/api/intake'].includes(path))return cors(json({data:null,error:{message:'Not found'}},404),origin);
  try{
   if(path==='/api/intake'){
    // Service-to-service only. Do not enable this endpoint until Turnstile,
    // rate-limiting and privacy notice are verified upstream, and the owner has confirmed MFA.
    if(origin||!env.DB||!await equalSecret(request.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1],env.BOOKING_INTAKE_SECRET))throw err('Server credentials required',401);
    if(env.BOOKING_INTAKE_ENABLED!=='true')throw err('Website intake not enabled',503);
    return json({data:await intake(env.DB,await body(request)),error:null});
   }
   const payload=await body(request),name=path==='/api/rpc'?payload.name:null;
   // Owner explicitly selected Google-only login. The original TOTP mode remains
   // available for a controlled rollback; it is not activated by any client input.
   const googleOnly=env.NAMUUN_LOGIN_METHOD!=='totp';
   const identityOnly=googleOnly?name==='claim_staff_access':['claim_staff_access','mfa_begin','mfa_confirm','mfa_verify','mfa_logout'].includes(name);
   const keys=await mfaKeys(env),a=await actor(request,env,identityOnly);
   const token=request.headers.get('X-Namuun-MFA');
   const session=googleOnly?await verifiedGoogleSession(env.DB,a,token,keys):await verifiedMfaSession(env.DB,a,token,keys);
   if(name==='claim_staff_access')return cors(json({data:googleOnly?googleProfile(a,session):await mfaProfile(env.DB,a,session),error:null}),origin);
   if(googleOnly){
    if(name==='google_session_start')return cors(json({data:await startGoogleSession(env.DB,a,keys),error:null}),origin);
    if(name==='google_session_logout'){
     if(!session)throw err('Staff session required',403);
     await actorBatch(env.DB,a,[p(env.DB,'UPDATE mfa_sessions SET revoked_at_ms=? WHERE session_hash=? AND profile_id=? AND revoked_at_ms IS NULL',Date.now(),session.session_hash,a.id),audit(env.DB,a,'google_session_logout',a.id)]);
     return cors(json({data:{revoked:true},error:null}),origin);
    }
    if(['mfa_begin','mfa_confirm','mfa_verify','mfa_logout'].includes(name))throw err('Authenticator login is disabled',410);
   }else{
    if(name==='mfa_begin')return cors(json({data:await mfaBegin(env.DB,a,keys),error:null}),origin);
    if(name==='mfa_confirm'||name==='mfa_verify')return cors(json({data:await mfaConfirmOrVerify(env.DB,a,keys,asObj(payload.args).p_code,name),error:null}),origin);
    if(name==='mfa_logout')return cors(json({data:await mfaLogout(env.DB,a,session),error:null}),origin);
   }
   if(!session)throw err('Staff session required',403);
   if(a.role==='psychologist')await actorBatch(env.DB,a,[p(env.DB,'UPDATE psychologists SET profile_id=? WHERE email=? COLLATE NOCASE AND profile_id IS NULL',a.id,a.email)]);
   // Expiry maintenance runs only after a verified active staff session.
   await p(env.DB,"UPDATE bookings SET status='expired',updated_by=NULL,updated_at=? WHERE status='pending' AND hold_expires_at<=?",now(),now()).run();
   const result=path==='/api/query'?await query(env.DB,a,payload):{data:await rpc(env.DB,a,payload),error:null};
   return cors(json(result),origin);
  }catch(e){const safe=sanitizedError(e);return cors(json({data:null,error:{message:safe.message}},safe.status),origin);}
 }
};



