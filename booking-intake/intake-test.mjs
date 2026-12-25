import assert from 'node:assert/strict';
import worker from './worker.mjs';
const secret='test-only-not-a-real-secret-1234567890';
const env={TELEGRAM_BOT_TOKEN:'test',TELEGRAM_CHAT_ID:'-123',TURNSTILE_SECRET:'test',ADMIN_INTAKE_ENABLED:'true',ADMIN_INTAKE_SECRET:secret};
let calls=[],fail=false;
globalThis.fetch=async(url,opt)=>{
 if(url.includes('siteverify'))return Response.json({success:true,hostname:'namuun.site',action:'namuun_booking'});
 if(url.includes('/api/intake')){calls.push({kind:'admin',body:JSON.parse(opt.body),auth:opt.headers.Authorization});return fail?Response.json({error:{message:'unavailable'}},{status:409}):Response.json({data:{id:'mock',status:'pending',appointment_confirmed:false}});}
 calls.push({kind:'telegram',body:JSON.parse(opt.body)});return Response.json({ok:true,result:{message_id:1,chat:{id:-123}}});
};
const day=new Date(Date.now()+86400000).toISOString().slice(0,10);
const base={name:'Тест',tel:'80800000',date:day,time:'10:00',mode:'Биечлэн',token:'fake',service:'Ганцаарчилсан зөвлөгөө'};
async function req(payload,environment=env){return worker.fetch(new Request('https://example.invalid/booking',{method:'POST',headers:{Origin:'https://namuun.site','Content-Type':'application/json'},body:JSON.stringify(payload)}),environment)}
let r=await req(base);assert.equal(r.status,200);assert.equal((await r.json()).admin_saved,true);assert.equal(calls[0].auth,'Bearer '+secret);assert.equal(calls[0].body.start_at,day+'T10:00:00+08:00');assert.equal(calls[0].body.mode,'onsite');assert.equal(calls[0].body.request_key.length,64);assert.equal(calls[1].kind,'telegram');
calls=[];r=await req({...base,mode:'Онлайн',tel:'+821012345678',location:'БНСУ, Сөүл',timezone:'Asia/Seoul',email:'example@example.invalid'});assert.equal((await r.json()).admin_saved,true);assert.equal(calls[0].body.timezone,'Asia/Seoul');assert.equal(calls[0].body.email,'example@example.invalid');
calls=[];fail=true;r=await req(base);assert.equal(r.status,200);assert.equal((await r.json()).admin_saved,false);assert.equal(calls[1].kind,'telegram');
calls=[];r=await req(base,{...env,ADMIN_INTAKE_ENABLED:'false'});assert.equal(r.status,200);assert.equal((await r.json()).admin_saved,false);assert.equal(calls.length,1);assert.equal(calls[0].kind,'telegram');
calls=[];fail=false;r=await req({...base,service:undefined});assert.equal((await r.json()).admin_saved,true);assert.equal(calls[0].body.service_name,'Үйлчилгээ тодорхойлоогүй');
console.log('Admin intake routing + timezone + Telegram fallback PASS (mock only)');
