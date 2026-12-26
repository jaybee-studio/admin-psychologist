// Run in Node >=24. Uses SQLite in memory and locally generated RSA fixture.
// No real D1, Firebase, client data, or network requests.
import workerEntry,{validateFirebase,certificateSPKI,totpCode} from './worker.mjs';
import {readFileSync} from 'node:fs';
const SCHEMA=readFileSync(new URL('./schema.sql',import.meta.url),'utf8')+readFileSync(new URL('./mfa-app.sql',import.meta.url),'utf8')+readFileSync(new URL('./website-requests.sql',import.meta.url),'utf8');
const CERT_URL='https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const addMinutes=(v,m)=>new Date(+new Date(v)+m*60000).toISOString();

import {generateKeyPairSync,sign} from 'node:crypto'; import assert from 'node:assert/strict';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const spki=publicKey.export({type:'spki',format:'der'});
const der=(tag,bytes)=>Buffer.concat([Buffer.from([tag,...(bytes.length<128?[bytes.length]:bytes.length<256?[0x81,bytes.length]:[0x82,bytes.length>>8,bytes.length&255])]),bytes]);
const seq=(...items)=>der(0x30,Buffer.concat(items));
const cert=seq(seq(der(0xa0,der(2,Buffer.from([2]))),der(2,Buffer.from([1])),seq(),seq(),seq(),seq(),spki),seq(),der(3,Buffer.from([0])));
const certificate='-----BEGIN CERTIFICATE-----\n'+cert.toString('base64')+'\n-----END CERTIFICATE-----';
assert.deepEqual(Buffer.from(certificateSPKI(certificate)),spki);
const fakeFetch=async(u)=>{assert.equal(u,CERT_URL);return new Response(JSON.stringify({test:certificate}),{headers:{'Cache-Control':'max-age=300'}})};
const n=Math.floor(Date.now()/1000),project='namuun-test',claims={iss:'https://securetoken.google.com/'+project,aud:project,sub:'synthetic-uid',iat:n-1,auth_time:n-10,exp:n+3599,email:'owner@example.invalid',email_verified:true,firebase:{sign_in_provider:'google.com'}};
const enc=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
function token(c=claims,h={alg:'RS256',kid:'test'}){const t=enc(h)+'.'+enc(c);return t+'.'+sign('RSA-SHA256',Buffer.from(t),privateKey).toString('base64url')}
assert.equal((await validateFirebase(token(),project,fakeFetch)).email,'owner@example.invalid');
for(const bad of [{aud:'different'},{iss:'https://evil.invalid'},{exp:n-20},{iat:n+1000},{email_verified:false},{firebase:{sign_in_provider:'password'}},{sub:''},{auth_time:n+1000}])
 await assert.rejects(validateFirebase(token({...claims,...bad}),project,fakeFetch));
await assert.rejects(validateFirebase(token(claims,{alg:'none',kid:'test'}),project,fakeFetch));
const good=token(); const forged=good.split('.')[0]+'.'+enc({...claims,email:'other@example.invalid'})+'.'+good.split('.')[2];
await assert.rejects(validateFirebase(forged,project,fakeFetch));
console.log('Firebase signed-token valid + 10 rejection cases passed');

import {DatabaseSync} from 'node:sqlite';
const sq=new DatabaseSync(':memory:');sq.exec(SCHEMA);
class Stmt{constructor(q,args=[]){this.q=q;this.args=args;} bind(...a){return new Stmt(this.q,a)} async first(){return sq.prepare(this.q).get(...this.args)||null} async all(){return {results:sq.prepare(this.q).all(...this.args)}} async run(){return {meta:sq.prepare(this.q).run(...this.args)}}}
const DB={prepare:q=>new Stmt(q),batch:async stmts=>{sq.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sq.exec('COMMIT');return r}catch(e){sq.exec('ROLLBACK');throw e}}};
globalThis.fetch=fakeFetch;
const env={NAMUUN_LOGIN_METHOD:'totp',DB,ADMIN_EMAIL:claims.email,FIREBASE_PROJECT_ID:project,MFA_MASTER_SECRET:'0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',BOOKING_INTAKE_SECRET:'test-only-long-synthetic-secret-123456789'};
const outsider=token({...claims,email:'unknown@example.invalid',sub:'unknown-uid'});
const practitioner=token({...claims,email:'psych@example.invalid',sub:'psych-uid'});
const manager=token({...claims,email:'manager@example.invalid',sub:'manager-uid'});
const ownerToken=token();
const sessions=new Map();
async function request(path,body,t=ownerToken,origin='https://namuun.site'){const headers={'Content-Type':'application/json'};if(t)headers.Authorization='Bearer '+t;if(sessions.has(t))headers['X-Namuun-MFA']=sessions.get(t);if(origin)headers.Origin=origin;const r=await workerEntry.fetch(new Request('https://namuun.site'+path,{method:'POST',headers,body:JSON.stringify(body)}),env);return {status:r.status,...await r.json()}}
const call=(name,args={},t)=>request('/admin/api/rpc',{name,args},t);
const act=(name,action,payload,t)=>call(name,{p_action:action,p_payload:payload},t);
const get=(table,t,fields={})=>request('/admin/api/query',{table,...fields},t);
function ok(r){assert.equal(r.status,200,JSON.stringify(r));return r.data}
const base32Decode=s=>{let buf=0,bits=0,arr=[];for(const c of s){buf=(buf<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);bits+=5;if(bits>=8){bits-=8;arr.push((buf>>bits)&255)}}return Uint8Array.from(arr)};
assert.equal(await totpCode(new TextEncoder().encode('12345678901234567890'),1),'287082');
async function enroll(t){const c=ok(await call('claim_staff_access',{},t));assert.equal(c.mfa_required,true);assert.equal(c.mfa_enrolled,false);const b=ok(await call('mfa_begin',{},t));assert.equal(b.secret.length,32);assert.equal((await call('mfa_begin',{},t)).status,409);assert.equal(ok(await call('claim_staff_access',{},t)).mfa_pending,true);const raw=base32Decode(b.secret);const code=await totpCode(raw,Math.floor(Date.now()/30000));const verified=ok(await call('mfa_confirm',{p_code:code},t));assert.ok(verified.mfa_token.startsWith('v1.'));sessions.set(t,verified.mfa_token);assert.equal(ok(await call('claim_staff_access',{},t)).mfa_required,false);assert.equal((await call('mfa_verify',{p_code:code},t)).status,403);return {secret:b.secret,raw,code,profile:c};}
assert.equal((await call('claim_staff_access',{},outsider)).status,403);
assert.equal((await request('/api/query',{table:'clients'},null)).status,401);
assert.equal((await request('/api/query',{table:'clients'},ownerToken,'https://evil.invalid')).status,403);
const first=ok(await call('claim_staff_access'));assert.equal(first.role,'super_admin');assert.equal(first.mfa_required,true);assert.equal((await get('clients')).status,403);assert.equal((await call('staff_access_manage',{p_action:'add',p_email:'denied@example.invalid',p_full_name:'Denied',p_role:'admin'})).status,403);assert.equal(sq.prepare('SELECT count(*) n FROM profiles').get().n,1);
const ownerFactor=await enroll(ownerToken);const own=ok(await call('claim_staff_access'));assert.equal(own.role,'super_admin');assert.equal(own.mfa_enrolled,true);
const row=sq.prepare('SELECT * FROM mfa_factors WHERE profile_id=?').get(own.id);assert.ok(!JSON.stringify(row).includes(ownerFactor.secret));assert.equal(row.state,'active');
const savedSession=sessions.get(ownerToken);sessions.set(ownerToken,savedSession.slice(0,-3)+'abc');assert.equal((await get('bookings')).status,403);sessions.set(ownerToken,savedSession);
const laterToken=token({...claims,auth_time:n-20});sessions.set(laterToken,savedSession);assert.equal((await get('bookings',laterToken)).status,403);sessions.delete(laterToken);
const nativeOnly=token({...claims,firebase:{sign_in_provider:'google.com',sign_in_second_factor:'totp'}});assert.equal((await get('bookings',nativeOnly)).status,403);
ok(await call('staff_access_manage',{p_action:'add',p_email:'psych@example.invalid',p_full_name:'Synthetic Psych',p_role:'psychologist'}));
ok(await call('staff_access_manage',{p_action:'add',p_email:'manager@example.invalid',p_full_name:'Synthetic Manager',p_role:'admin'}));
await enroll(manager);assert.equal(ok(await call('claim_staff_access',{},manager)).role,'admin');
assert.equal((await call('staff_access_manage',{p_action:'disable',p_email:'psych@example.invalid'},manager)).status,403);
assert.equal((await call('staff_access_manage',{p_action:'disable',p_email:claims.email})).status,403);
const pa=ok(await act('psychologist_manage','save',{display_name:'Synthetic Psych',email:'psych@example.invalid'})).id;
const pb=ok(await act('psychologist_manage','save',{display_name:'Other Psych'})).id;
await enroll(practitioner);assert.equal(ok(await call('claim_staff_access',{},practitioner)).role,'psychologist');
assert.equal(ok(await get('psychologists',practitioner)).length,1);
const earlyStart=new Date(Date.now()+86400000);earlyStart.setUTCSeconds(0,0);
const earlyPayload={request_key:'synthetic-before-services-001',service_name:'Unconfigured example consultation',start_at:earlyStart.toISOString(),full_name:'Synthetic Unassigned',phone:'12345678',mode:'onsite',timezone:'Asia/Ulaanbaatar',journal:'MUST_NOT_STORE_CLINICAL_DATA'};
assert.equal((await request('/api/intake',earlyPayload,env.BOOKING_INTAKE_SECRET,null)).status,503);
env.BOOKING_INTAKE_ENABLED='true';
assert.equal((await request('/api/intake',earlyPayload,env.BOOKING_INTAKE_SECRET,'https://namuun.site')).status,401);
const unassigned=ok(await request('/api/intake',earlyPayload,env.BOOKING_INTAKE_SECRET,null));assert.equal(unassigned.status,'pending');assert.equal(unassigned.appointment_confirmed,false);
assert.equal(sq.prepare('SELECT COUNT(*) n FROM bookings').get().n,0);assert.equal(sq.prepare('SELECT COUNT(*) n FROM services').get().n,0);assert.equal(sq.prepare('SELECT COUNT(*) n FROM clients').get().n,0);
const earlyRows=ok(await get('website_requests',manager));assert.equal(earlyRows.length,1);assert.equal(earlyRows[0].service_name,earlyPayload.service_name);assert.ok(!JSON.stringify(earlyRows).includes('MUST_NOT_STORE_CLINICAL_DATA'));assert.ok(!Object.hasOwn(earlyRows[0],'request_key'));
assert.equal((await get('website_requests',practitioner)).status,403);assert.equal((await act('website_request_manage','cancel',{id:unassigned.id},practitioner)).status,403);
assert.equal((await get('website_requests',nativeOnly)).status,403);
const rejected=ok(await act('website_request_manage','cancel',{id:unassigned.id},manager));assert.equal(rejected.status,'cancelled');
assert.equal((await act('website_request_manage','cancel',{id:unassigned.id})).status,409);
const service=ok(await act('workspace_record_manage','service_save',{name:'Example',duration_minutes:60,price:100})).id;
for(const q of [pa,pb]){
 ok(await act('psychologist_manage','set_services',{id:q,service_ids:[service]}));
 ok(await act('psychologist_manage','set_hours',{id:q,hours:[{weekday:1,start_time:'09:00',end_time:'17:00'}]}));
}
const d=new Date(Date.now()+7*86400000);while(d.getUTCDay()!==1)d.setUTCDate(d.getUTCDate()+1);
d.setUTCHours(2,0,0,0);const start=d.toISOString(),startHalf=addMinutes(start,30),end=addMinutes(start,60);
const book=(q,start_at,t)=>act('booking_manage','create',{psychologist_id:q,service_id:service,start_at,full_name:'Synthetic Client',phone:'12345678',mode:'onsite'},t);
const b1=ok(await book(pa,start)).id,b2=ok(await book(pb,start)).id;
assert.ok(b1!==b2);
assert.equal((await book(pa,startHalf)).status,409);
assert.equal((await get('bookings',practitioner)).data.length,1);
assert.equal((await get('clients',practitioner)).data.length,1);
assert.equal((await act('booking_manage','cancel',{id:b2},practitioner)).status,403);
assert.equal((await act('psychologist_manage','set_hours',{id:pa,hours:[]})).status,409);
assert.equal((await get('working_hours',ownerToken,{filters:[{column:'psychologist_id',op:'eq',value:pa}]})).data.length,1);
assert.equal((await act('psychologist_manage','add_exception',{id:pa,start_at:start,end_at:end})).status,409);
assert.equal((await request('/api/query',{table:'staff_audit'})).status,400);
assert.equal((await get('clients',ownerToken,{filters:[{column:'id; DROP TABLE clients',op:'eq',value:'x'}]})).status,400);
assert.equal((await request('/api/intake',{foo:'bar'},ownerToken,null)).status,401);
const intakePayload={request_key:'synthetic-idempotency-key-001',psychologist_id:pa,service_id:service,start_at:end,full_name:'External Test',phone:'12345678',mode:'online',timezone:'Asia/Manila',location:'Synthetic Manila',email:'client@example.invalid'};
const rec=ok(await request('/api/intake',intakePayload,env.BOOKING_INTAKE_SECRET,null));
const rec2=ok(await request('/api/intake',intakePayload,env.BOOKING_INTAKE_SECRET,null));assert.equal(rec.id,rec2.id);assert.equal(rec2.duplicate,true);
assert.equal(rec.status,'pending');assert.equal(rec.appointment_confirmed,false);assert.equal(ok(await get('bookings',practitioner)).length,1);
const beforeClients=sq.prepare('SELECT COUNT(*) n FROM clients').get().n;
assert.equal((await act('website_request_manage','assign',{id:rec.id,psychologist_id:pa,service_id:service,start_at:start})).status,409);
assert.equal(sq.prepare('SELECT COUNT(*) n FROM clients').get().n,beforeClients);
assert.equal(ok(await get('website_requests',ownerToken,{filters:[{column:'id',op:'eq',value:rec.id}],single:true})).status,'pending');
const converted=ok(await act('website_request_manage','assign',{id:rec.id,psychologist_id:pa,service_id:service}));assert.equal(converted.status,'converted');assert.equal(converted.booking.status,'pending');assert.equal(converted.booking.mode,'online');assert.equal(converted.booking.timezone,'Asia/Manila');
assert.equal(ok(await get('bookings',practitioner)).length,2);
assert.equal((await act('website_request_manage','assign',{id:rec.id,psychologist_id:pa,service_id:service})).status,409);
assert.equal((await act('website_request_manage','cancel',{id:rec.id})).status,409);
const duplicateAfterAssign=ok(await request('/api/intake',intakePayload,env.BOOKING_INTAKE_SECRET,null));assert.equal(duplicateAfterAssign.id,rec.id);assert.equal(duplicateAfterAssign.status,'converted');assert.equal(duplicateAfterAssign.appointment_confirmed,false);
const confirmed=ok(await act('booking_manage','confirm',{id:converted.assigned_booking_id}));assert.equal(confirmed.status,'confirmed');
assert.ok(ok(await get('notification_jobs',ownerToken)).some(r=>r.type==='booking_confirmed'));
const directConfirm=ok(await request('/api/intake',{...intakePayload,request_key:'synthetic-direct-confirm-002',start_at:addMinutes(end,60)},env.BOOKING_INTAKE_SECRET,null));const explicit=ok(await act('website_request_manage','assign',{id:directConfirm.id,psychologist_id:pa,service_id:service,status:'confirmed'}));assert.equal(explicit.booking.status,'confirmed');assert.ok(ok(await get('notification_jobs',ownerToken)).some(r=>r.booking_id===explicit.assigned_booking_id&&r.type==='booking_confirmed'));
assert.ok(ok(await call('staff_audit_list')).some(r=>r.event_type==='website_request_assigned'&&r.target_id===rec.id));
assert.ok(ok(await call('staff_audit_list')).some(r=>r.event_type==='website_request_cancelled'&&r.target_id===unassigned.id));
const legacyKey='synthetic-legacy-intake-001';sq.prepare('UPDATE bookings SET request_key=? WHERE id=?').run(legacyKey,b2);const legacy=ok(await request('/api/intake',{...earlyPayload,request_key:legacyKey},env.BOOKING_INTAKE_SECRET,null));assert.equal(legacy.id,b2);assert.equal(legacy.duplicate,true);assert.equal(legacy.appointment_confirmed,false);
ok(await call('staff_access_manage',{p_action:'disable',p_email:'psych@example.invalid'}));
assert.equal((await get('bookings',practitioner)).status,403);
ok(await call('staff_access_manage',{p_action:'enable',p_email:'psych@example.invalid'}));assert.equal((await get('bookings',practitioner)).status,403);assert.equal(ok(await call('claim_staff_access',{},practitioner)).mfa_required,true);
ok(await call('staff_access_manage',{p_action:'add',p_email:'rate@example.invalid',p_full_name:'Rate Test',p_role:'admin'}));const rateToken=token({...claims,email:'rate@example.invalid',sub:'rate-uid'});const rateSeed=ok(await call('mfa_begin',{},rateToken));assert.equal(rateSeed.secret.length,32);for(let i=0;i<5;i++)assert.equal((await call('mfa_confirm',{p_code:'wrong'},rateToken)).status,403);assert.equal((await call('mfa_confirm',{p_code:'wrong'},rateToken)).status,429);
const challenge2=await totpCode(ownerFactor.raw,Math.floor(Date.now()/30000)+1);const renewed=ok(await call('mfa_verify',{p_code:challenge2},ownerToken));assert.equal((await get('bookings')).status,403);sessions.set(ownerToken,renewed.mfa_token);assert.ok(ok(await get('bookings')).length);ok(await call('mfa_logout'));assert.equal((await get('bookings')).status,403);
console.log('D1-compatible app MFA API tests passed: RFC6238 vector, no secret plaintext, enrollment once, 1FA denial, invalid/tampered/session binding/native fallback denial, replay, rate limit, revoke on staff disable, logout; verified login, roles/disable, isolated reads, atomic booking overlap, rejected schedule edits, idempotent unassigned request intake with zero services, no invented appointment, explicit enable gate, no clinical data, admin-only inbox, atomic conflict rollback, assignment/cancel audit and immutability, confirmation queue, legacy dedup, origin and secret denial');




// Google-only mode: no TOTP enrollment or challenge, but the Firebase signature,
// exact allowlist, UID, revocable session, expiry, role and origin checks remain.
env.NAMUUN_LOGIN_METHOD='google';
sessions.clear();
assert.equal((await call('claim_staff_access',{},outsider)).status,403);
assert.equal((await request('/api/query',{table:'clients'},null)).status,401);
const gc=ok(await call('claim_staff_access'));assert.equal(gc.auth_method,'google');assert.equal(gc.session_required,true);
assert.equal((await get('clients')).status,403);assert.equal((await call('mfa_begin')).status,410);
async function googleLogin(t){const c=ok(await call('claim_staff_access',{},t));assert.equal(c.auth_method,'google');const g=ok(await call('google_session_start',{},t));assert.ok(g.session_token.startsWith('g1.'));sessions.set(t,g.session_token);assert.equal(ok(await call('claim_staff_access',{},t)).session_required,false);return g.session_token;}
const gt=await googleLogin(ownerToken);assert.ok(Array.isArray(ok(await get('clients'))));
sessions.set(ownerToken,gt.slice(0,-3)+(gt.endsWith('abc')?'xyz':'abc'));assert.equal((await get('clients')).status,403);sessions.set(ownerToken,gt);
const mismatch=token({...claims,sub:'other-sub'});sessions.set(mismatch,gt);assert.equal((await get('clients',mismatch)).status,403);
const reauth=token({...claims,auth_time:n-25});sessions.set(reauth,gt);assert.equal((await get('clients',reauth)).status,403);
await googleLogin(manager);await googleLogin(practitioner);assert.equal(ok(await get('psychologists',practitioner)).length,1);
assert.equal((await call('staff_access_manage',{p_action:'disable',p_email:'psych@example.invalid'},manager)).status,403);
assert.equal((await get('website_requests',practitioner)).status,403);
ok(await call('staff_access_manage',{p_action:'disable',p_email:'psych@example.invalid'}));assert.equal((await get('bookings',practitioner)).status,403);
ok(await call('staff_access_manage',{p_action:'enable',p_email:'psych@example.invalid'}));assert.equal((await get('bookings',practitioner)).status,403);
ok(await call('google_session_logout'));assert.equal((await get('clients')).status,403);
console.log('Google-only verified login, UID/token binding, tamper denial, outsider denial, no OTP, revocable sessions, role isolation, staff disable/re-enable and logout passed');
