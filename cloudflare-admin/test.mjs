// Run in Node >=24. Uses SQLite in memory and locally generated RSA fixture.
// No real D1, Firebase, client data, or network requests.
import workerEntry,{validateFirebase,certificateSPKI} from './worker.mjs';
import {readFileSync} from 'node:fs';
const SCHEMA=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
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
const n=Math.floor(Date.now()/1000),project='namuun-test',claims={iss:'https://securetoken.google.com/'+project,aud:project,sub:'synthetic-uid',iat:n-1,auth_time:n-10,exp:n+3599,email:'owner@example.invalid',email_verified:true,firebase:{sign_in_provider:'google.com',sign_in_second_factor:'totp'}};
const enc=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
function token(c=claims,h={alg:'RS256',kid:'test'}){const t=enc(h)+'.'+enc(c);return t+'.'+sign('RSA-SHA256',Buffer.from(t),privateKey).toString('base64url')}
assert.equal((await validateFirebase(token(),project,fakeFetch)).email,'owner@example.invalid');
assert.equal((await validateFirebase(token(),project,fakeFetch)).mfa_verified,true);
assert.equal((await validateFirebase(token({...claims,firebase:{sign_in_provider:'google.com'}}),project,fakeFetch)).mfa_verified,false);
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
const env={DB,ADMIN_EMAIL:claims.email,FIREBASE_PROJECT_ID:project,BOOKING_INTAKE_SECRET:'test-only-long-synthetic-secret-123456789'};
const outsider=token({...claims,email:'unknown@example.invalid',sub:'unknown-uid'});
const practitioner=token({...claims,email:'psych@example.invalid',sub:'psych-uid'});
const manager=token({...claims,email:'manager@example.invalid',sub:'manager-uid'});
const ownerToken=token();
const owner1FA=token({...claims,firebase:{sign_in_provider:'google.com'}});
const ownerPhoneMFA=token({...claims,firebase:{sign_in_provider:'google.com',sign_in_second_factor:'phone'}});
const ownerTamperedMFA=owner1FA.split('.')[0]+'.'+enc(claims)+'.'+owner1FA.split('.')[2];
const practitioner1FA=token({...claims,email:'psych@example.invalid',sub:'psych-uid',firebase:{sign_in_provider:'google.com'}});
async function request(path,body,t=ownerToken,origin='https://namuun.site'){const headers={'Content-Type':'application/json'};if(t)headers.Authorization='Bearer '+t;if(origin)headers.Origin=origin;const r=await workerEntry.fetch(new Request('https://namuun.site'+path,{method:'POST',headers,body:JSON.stringify(body)}),env);return {status:r.status,...await r.json()}}
const call=(name,args={},t)=>request('/admin/api/rpc',{name,args},t);
const act=(name,action,payload,t)=>call(name,{p_action:action,p_payload:payload},t);
const get=(table,t,fields={})=>request('/admin/api/query',{table,...fields},t);
function ok(r){assert.equal(r.status,200,JSON.stringify(r));return r.data}
assert.equal((await call('claim_staff_access',{},outsider)).status,403);
assert.equal((await request('/api/query',{table:'clients'},null)).status,401);
assert.equal((await request('/api/query',{table:'clients'},ownerToken,'https://evil.invalid')).status,403);
const enroll=ok(await call('claim_staff_access',{},owner1FA));assert.equal(enroll.role,'super_admin');assert.equal(enroll.mfa_required,true);assert.deepEqual(Object.keys(enroll).sort(),['full_name','id','is_active','mfa_required','role']);
for(const mfaMissing of [owner1FA,ownerPhoneMFA]){
 assert.equal(ok(await call('claim_staff_access',{},mfaMissing)).mfa_required,true);
 assert.equal((await get('clients',mfaMissing)).status,403);
 assert.equal((await call('staff_access_list',{},mfaMissing)).status,403);
 assert.equal((await call('staff_access_manage',{p_action:'add',p_email:'bad@example.invalid',p_full_name:'Denied',p_role:'admin'},mfaMissing)).status,403);
 assert.equal((await act('workspace_record_manage','service_save',{name:'Denied',duration_minutes:60,price:100},mfaMissing)).status,403);
 assert.equal((await request('/api/intake',{foo:'bar'},mfaMissing,null)).status,401);
}
assert.equal((await get('clients',ownerTamperedMFA)).status,401);
assert.equal(sq.prepare('SELECT COUNT(*) n FROM services').get().n,0);
assert.equal(sq.prepare('SELECT COUNT(*) n FROM profiles').get().n,1);
const own=ok(await call('claim_staff_access'));assert.equal(own.role,'super_admin');assert.equal(own.mfa_required,false);
ok(await call('staff_access_manage',{p_action:'add',p_email:'psych@example.invalid',p_full_name:'Synthetic Psych',p_role:'psychologist'}));
ok(await call('staff_access_manage',{p_action:'add',p_email:'manager@example.invalid',p_full_name:'Synthetic Manager',p_role:'admin'}));
assert.equal(ok(await call('claim_staff_access',{},manager)).role,'admin');
assert.equal((await call('staff_access_manage',{p_action:'disable',p_email:'psych@example.invalid'},manager)).status,403);
assert.equal((await call('staff_access_manage',{p_action:'disable',p_email:claims.email})).status,403);
const pa=ok(await act('psychologist_manage','save',{display_name:'Synthetic Psych',email:'psych@example.invalid'})).id;
const pb=ok(await act('psychologist_manage','save',{display_name:'Other Psych'})).id;
assert.equal(ok(await call('claim_staff_access',{},practitioner1FA)).mfa_required,true);
assert.equal((await get('psychologists',practitioner1FA)).status,403);
assert.equal(ok(await call('claim_staff_access',{},practitioner)).role,'psychologist');
assert.equal(ok(await get('psychologists',practitioner)).length,1);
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
assert.equal(ok(await get('bookings',practitioner)).length,2);
const confirmed=ok(await act('booking_manage','confirm',{id:rec.id}));assert.equal(confirmed.status,'confirmed');
assert.ok(ok(await get('notification_jobs',ownerToken)).some(r=>r.type==='booking_confirmed'));
ok(await call('staff_access_manage',{p_action:'disable',p_email:'psych@example.invalid'}));
assert.equal((await get('bookings',practitioner)).status,403);
console.log('D1-compatible API tests passed: TOTP requirement/1FA+phone MFA denials, unchanged claim-only profile, tampered MFA denied, verified login, roles/disable, isolated reads, atomic booking overlap, rejected schedule edits, idempotent intake, confirmation queue, origin and secret denial');

