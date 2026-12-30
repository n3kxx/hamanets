// Firebase sync over REST. Every record is one Firestore document; changes are merged record by record.
const KINDS=['accounts','categories','tx','recurring','goals','debts'];
const stable=o=>Array.isArray(o)?'['+o.map(stable).join(',')+']':o&&typeof o==='object'?'{'+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(o[k])).join(',')+'}':JSON.stringify(o??null);
const digest=o=>{const s=stable(o);let a=2166136261,b=5381;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,16777619);b=(Math.imul(b,33)+c)|0}return (a>>>0).toString(36)+'.'+(b>>>0).toString(36)+'.'+s.length};
function records(db){const m=new Map();for(const k of KINDS)for(const x of db[k])m.set(k+'_'+x.id,{k,d:x});m.set('rates_rates',{k:'rates',d:{rates:db.settings.rates,ratesDate:db.settings.ratesDate}});return m}
function okRecord(k,d){
  if(!d||typeof d!=='object')return false;
  if(k==='rates')return d.rates&&d.rates.EUR===1&&d.rates.UAH>0&&d.rates.ALL>0;
  if(!KINDS.includes(k)||!/^[a-z0-9]+$/i.test(d.id))return false;
  if(k==='accounts')return ['EUR','UAH','ALL'].includes(d.cur);
  if(k==='tx'||k==='recurring'||k==='debts')return ['EUR','UAH','ALL'].includes(d.cur)&&typeof d.amount==='number';
  if(k==='goals')return Array.isArray(d.items);
  return true;
}
function applyRemote(db,remote){
  const map=db.sync.map,local=records(db);let changed=0;
  for(const r of remote){
    const key=r.key,mine=local.get(key),known=map[key];
    const dirty=known!==undefined&&(mine?digest(mine.d):'')!==known;
    if(dirty)continue;
    if(r.del){
      if(mine&&mine.k!=='rates'){db[mine.k]=db[mine.k].filter(x=>x.id!==mine.d.id);local.delete(key);changed++}
      delete map[key];continue;
    }
    if(!okRecord(r.k,r.d)||key!==r.k+'_'+(r.k==='rates'?'rates':r.d.id))continue;
    map[key]=digest(r.d);
    if(mine&&digest(mine.d)===map[key])continue;
    if(r.k==='rates'){db.settings.rates=r.d.rates;db.settings.ratesDate=r.d.ratesDate}
    else{const i=db[r.k].findIndex(x=>x.id===r.d.id);i<0?db[r.k].push(r.d):db[r.k][i]=r.d}
    local.set(key,{k:r.k,d:r.d});changed++;
  }
  return changed;
}
function localChanges(db){
  const map=db.sync.map,local=records(db),out=[];
  for(const [key,v] of local){const h=digest(v.d);if(map[key]!==h)out.push({key,k:v.k,del:false,d:JSON.parse(JSON.stringify(v.d)),h})}
  for(const key in map)if(!local.has(key))out.push({key,k:key.split('_')[0],del:true,d:null});
  return out;
}
const Cloud={
  async post(url,body,token,form){
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:form?new URLSearchParams(body).toString():JSON.stringify(body)});
    const j=await res.json().catch(()=>({}));
    if(!res.ok){const e=j.error||(Array.isArray(j)&&j[0]&&j[0].error)||{};throw new Error(e.message||('HTTP '+res.status))}
    return j;
  },
  async signIn(cfg,email,password){
    const j=await this.post('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(cfg.apiKey),{email,password,returnSecureToken:true});
    return {cfg,email,uid:j.localId,refresh:j.refreshToken,cursor:'',map:{}};
  },
  async token(s){const j=await this.post('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(s.cfg.apiKey),{grant_type:'refresh_token',refresh_token:s.refresh},null,true);s.refresh=j.refresh_token;return j.id_token},
  root(s){return `projects/${encodeURIComponent(s.cfg.projectId)}/databases/(default)/documents`},
  async pull(s,token){
    const base='https://firestore.googleapis.com/v1/'+this.root(s)+'/users/'+s.uid+':runQuery',out=[];let cursor=s.cursor;
    for(let offset=0;;offset+=300){
      const q={from:[{collectionId:'items'}],orderBy:[{field:{fieldPath:'s'},direction:'ASCENDING'}],limit:300,offset};
      if(s.cursor)q.where={fieldFilter:{field:{fieldPath:'s'},op:'GREATER_THAN_OR_EQUAL',value:{timestampValue:s.cursor}}};
      const docs=(await this.post(base,{structuredQuery:q},token)).filter(x=>x.document);
      for(const {document:doc} of docs){const f=doc.fields;let d=null;try{d=JSON.parse(f.d.stringValue)}catch(e){}
        out.push({key:doc.name.split('/').pop(),k:f.k.stringValue,del:!!f.del.booleanValue,d});cursor=f.s.timestampValue}
      if(docs.length<300)break;
    }
    return {out,cursor};
  },
  async push(s,token,list){
    const root=this.root(s);
    await this.post('https://firestore.googleapis.com/v1/'+root+':commit',{writes:list.map(c=>({
      update:{name:`${root}/users/${s.uid}/items/${c.key}`,fields:{k:{stringValue:c.k},del:{booleanValue:c.del},d:{stringValue:JSON.stringify(c.d)}}},
      updateTransforms:[{fieldPath:'s',setToServerValue:'REQUEST_TIME'}]}))},token);
  },
  // alive() returns false when the database object was replaced while waiting for the network.
  async sync(db,alive){
    const s=db.sync,token=await this.token(s);
    const {out,cursor}=await this.pull(s,token);
    if(!alive())return 0;
    if(!s.cursor&&out.some(r=>r.k==='accounts'&&!r.del)&&!db.tx.length&&!db.goals.length&&!db.debts.length&&!db.recurring.length){db.accounts=[];db.categories=[]}
    const changed=applyRemote(db,out);s.cursor=cursor;
    const list=localChanges(db);
    for(let i=0;i<list.length;i+=300){
      const part=list.slice(i,i+300);await this.push(s,token,part);
      if(!alive())return changed;
      for(const c of part)c.del?delete s.map[c.key]:s.map[c.key]=c.h;
    }
    return changed;
  }
};
if(typeof module!=='undefined')module.exports={Cloud,applyRemote,localChanges,records,digest};
