// Datos locales, cola de pendientes y sincronización.
// Vista = última copia del servidor + operaciones pendientes. Guardar = una sola escritura atómica en la cola.
const DB='miappcontable';
export const TABLES=['accounts','movements','debts','debt_payments'];
export const FIELDS=['movement_type','account_id','destination_account_id','amount','occurred_on','concept','notes'];
const FIELDS_BY_TABLE={
 accounts:['name','account_type','opening_balance','is_active'],
 movements:FIELDS,
 debts:['debt_type','counterparty','concept','original_amount','start_date','due_date','notes'],
 debt_payments:['debt_id','account_id','amount','payment_date','notes']
};
const CRITICAL=FIELDS.slice(0,5);
const empty=()=>Object.fromEntries(TABLES.map(t=>[t,[]]));
let dbp;
function open(){
  return dbp??=new Promise((ok,ko)=>{
    const r=indexedDB.open(DB,1);
    r.onupgradeneeded=()=>{r.result.createObjectStore('snapshot');r.result.createObjectStore('queue',{keyPath:'seq',autoIncrement:true})};
    r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error);
  });
}
async function tx(mode,fn){
  const db=await open();
  return new Promise((ok,ko)=>{
    const t=db.transaction(['snapshot','queue'],mode,{durability:'strict'});let out;
    fn(t.objectStore('snapshot'),t.objectStore('queue'),v=>out=v);
    t.oncomplete=()=>ok(out);t.onerror=t.onabort=()=>ko(t.error);
  });
}
export const snapshot=async uid=>(await tx('readonly',(s,q,set)=>{const r=s.get(uid);r.onsuccess=()=>set(r.result)}))||empty();
export const queue=async uid=>(await tx('readonly',(s,q,set)=>{const r=q.getAll();r.onsuccess=()=>set(r.result)})).filter(o=>o.userId===uid);
export const enqueue=op=>tx('readwrite',(s,q)=>q.add({...op,status:'pending'}));
export const saveOp=op=>tx('readwrite',(s,q)=>q.put(op));
export const removeOp=seq=>tx('readwrite',(s,q)=>q.delete(seq));
const saveSnapshot=(uid,data)=>tx('readwrite',s=>s.put(data,uid));
// Guarda la fila confirmada y quita la operación en la misma transacción
const done=(op,row)=>tx('readwrite',(s,q)=>{
  const r=s.get(op.userId);
  r.onsuccess=()=>{
    const d=r.result||empty(),list=d[op.table],i=list.findIndex(x=>x.id===op.id);
    if(op.kind==='delete'){if(i>=0)list.splice(i,1)}
    else if(i<0)list.push(row);else if(op.kind==='update')list[i]=row;
    s.put(d,op.userId);q.delete(op.seq);
  };
});

export async function view(uid){
  const data=structuredClone(await snapshot(uid)),ops=await queue(uid);
  for(const op of ops){
    const list=data[op.table],i=list.findIndex(x=>x.id===op.id);
    if(op.kind==='delete'){if(i>=0)list.splice(i,1);continue}
    const row={...(i>=0?list[i]:{}),...op.row,_state:op.status};
    if(i>=0)list[i]=row;else list.push(row);
  }
  const by=k=>(a,b)=>String(b[k]||'').localeCompare(String(a[k]||''));
  data.accounts.sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||'')));
  data.movements.sort(by('occurred_on'));data.debts.sort(by('created_at'));data.debt_payments.sort(by('payment_date'));
  return {data,ops};
}

// Réplica de las vistas account_balances y debt_balances (en centavos para no acumular errores)
export function computeBalances({accounts,movements,debts,debt_payments}){
  const c=n=>Math.round(Number(n)*100),sum=new Map(accounts.map(a=>[a.id,c(a.opening_balance)]));
  const add=(id,v)=>{if(sum.has(id))sum.set(id,sum.get(id)+v)};
  for(const m of movements){
    add(m.account_id,m.movement_type==='income'?c(m.amount):-c(m.amount));
    if(m.movement_type==='transfer')add(m.destination_account_id,c(m.amount));
  }
  const debt=new Map(debts.map(d=>[d.id,d]));
  for(const p of debt_payments){const d=debt.get(p.debt_id);if(d)add(p.account_id,d.debt_type==='receivable'?c(p.amount):-c(p.amount))}
  return {
    balances:accounts.map(a=>({account_id:a.id,balance:sum.get(a.id)/100})),
    debtBalances:debts.map(d=>{
      const paid=debt_payments.filter(p=>p.debt_id===d.id).reduce((s,p)=>s+c(p.amount),0);
      return {...d,debt_id:d.id,total_paid:paid/100,outstanding_balance:(c(d.original_amount)-paid)/100};
    })
  };
}

const same=(f,a,b)=>f==='amount'?Number(a)===Number(b):(a??null)===(b??null);
const pick=(o,keys)=>Object.fromEntries(keys.map(k=>[k,o[k]??null]));
class Stop extends Error{}
function check(res){
  if(!res.error)return res;
  const s=res.status;
  if(!s||s===401||s===408||s===429||s>=500)throw new Stop(s===401?'Vuelve a iniciar sesión para sincronizar.':res.error.message);
  throw new Error(res.error.message);
}

async function send(sb,op){
  if(op.kind==='delete'){
    const result=check(await sb.from(op.table).delete().eq('id',op.id).select('id'));
    if(!result.data?.length){
      const current=check(await sb.from(op.table).select('id').eq('id',op.id).maybeSingle());
      if(current.data)throw new Error('Supabase no permitió eliminar este registro. Revisa las políticas RLS de DELETE.');
    }
    return done(op,null);
  }
  if(op.kind==='insert'){
    // El id se crea en el teléfono: reenviar la misma operación no duplica
    check(await sb.from(op.table).upsert(op.row,{onConflict:'id',ignoreDuplicates:true}));
    const {data}=check(await sb.from(op.table).select('*').eq('id',op.id).single());
    return done(op,data);
  }
  const fields=FIELDS_BY_TABLE[op.table];
  if(!fields)throw new Error('Tipo de registro no admitido para modificar.');
  if(op.table!=='movements'){
    const patch=pick(op.row,fields);
    const {data}=check(await sb.from(op.table).update(patch).eq('id',op.id).select());
    if(data?.length)return done(op,data[0]);
    throw new Error('No se pudo modificar el registro. Comprueba que exista y que tengas permiso.');
  }
  let version=op.base.version??1,patch=pick(op.row,fields);
  for(let attempt=0;attempt<3;attempt++){
    const {data}=check(await sb.from(op.table).update(patch).eq('id',op.id).eq('version',version).select());
    if(data.length)return done(op,data[0]);
    const {data:now}=check(await sb.from(op.table).select('*').eq('id',op.id).maybeSingle());
    if(!now)throw new Error('El movimiento ya no existe en la nube.');
    const mine=fields.filter(f=>!same(f,op.row[f],op.base[f])),theirs=fields.filter(f=>!same(f,now[f],op.base[f]));
    if(mine.every(f=>same(f,now[f],op.row[f])))return done(op,now);
    const unsafe=[...mine,...theirs].some(f=>CRITICAL.includes(f))||mine.some(f=>theirs.includes(f)&&!same(f,now[f],op.row[f]));
    if(unsafe)return saveOp({...op,status:'conflict',remote:now,error:'Se modificó en otro dispositivo.'});
    version=now.version;patch=pick(op.row,mine);
  }
  throw new Stop('El registro está cambiando; se reintentará.');
}

async function pull(sb,uid){
  const data={};
  for(const t of TABLES){
    data[t]=[];
    for(let from=0;;){
      const {data:page}=check(await sb.from(t).select('*').order('id').range(from,from+999));
      if(!page.length)break;
      data[t].push(...page);from+=page.length;
    }
  }
  await saveSnapshot(uid,data);
}

async function run(sb,uid){
  const {data:{session}}=await sb.auth.getSession();
  if(!session||session.user.id!==uid)throw new Stop('Sin conexión o sesión caducada.');
  const blocked=new Set();
  for(const op of await queue(uid)){
    const refs=[op.id,op.row.account_id,op.row.destination_account_id,op.row.debt_id].filter(Boolean);
    if(op.status!=='pending'){blocked.add(op.id);continue}
    if(refs.some(r=>blocked.has(r))){blocked.add(op.id);continue}
    try{await send(sb,op)}
    catch(e){
      if(e instanceof Stop||e instanceof TypeError)throw e;
      blocked.add(op.id);await saveOp({...op,status:'error',error:e.message});
    }
  }
  await pull(sb,uid);
}

let running=null,again=false;
export function sync(sb,uid){
  if(running){again=true;return running}
  const locked=fn=>navigator.locks?navigator.locks.request('mc-sync',fn):fn();
  return running=(async()=>{
    try{do{again=false;await locked(()=>run(sb,uid))}while(again);return {ok:true}}
    catch(e){return {ok:false,message:e.message}}
    finally{running=null}
  })();
}
