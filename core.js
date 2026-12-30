// Pure data logic: currencies, conversion, balances, recurring operations.
const CUR={EUR:{s:'€',n:'Євро'},UAH:{s:'₴',n:'Гривня'},ALL:{s:'L',n:'Лек'}};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const today=()=>iso(new Date());
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
const conv=(a,from,to,r)=>from===to?a:a/r[from]*r[to];
function defaults(){
  let nc=0,na=0;
  const cat=(type,name,icon,color)=>({id:'c'+(++nc),type,name,icon,color,budget:0,budgetCur:'EUR'});
  const acc=(name,cur,icon)=>({id:'a'+(++na),name,cur,icon,initial:0});
  return {v:1,
    settings:{display:'EUR',theme:'dark',rates:{EUR:1,UAH:48.03,ALL:89.40},ratesDate:'2026-12-29',remind:false,remindAt:'21:00',pin:null,lastReminder:''},
    accounts:[acc('Готівка, леки','ALL','💵'),acc('Картка, гривні','UAH','💳'),acc('Готівка, євро','EUR','💶')],
    categories:[
      cat('expense','Продукти','🛒','#35c98b'),cat('expense','Житло','🏠','#7c6cf6'),cat('expense','Комуналка','💡','#f2b544'),cat('expense','Кафе та ресторани','☕','#e8875a'),
      cat('expense','Транспорт','🚕','#4aa8ff'),cat('expense','Здоров’я','💊','#f0647a'),cat('expense','Спорт','🏋️','#2fc4c4'),cat('expense','Одяг','👕','#d66bd6'),
      cat('expense','Розваги','🎬','#9b8cff'),cat('expense','Подорожі','✈️','#3fb6e8'),cat('expense','Підписки','🔁','#a0a7bd'),cat('expense','Інше','📦','#8b91a7'),
      cat('income','Зарплата','💼','#35c98b'),cat('income','Бонус','🎁','#f2b544'),cat('income','Інші доходи','➕','#4aa8ff')],
    tx:[],recurring:[],goals:[],debts:[]};
}
// How much a transaction changes an account, in that account's currency.
function effect(t,acc,r){
  const rr=t.rates||r;let s=0;
  if(t.accountId===acc.id){const v=conv(t.amount,t.cur,acc.cur,rr);s+=(t.type==='income'||(t.type==='debt'&&t.sign>0))?v:-v;}
  if(t.type==='transfer'&&t.toId===acc.id)s+=conv(t.amountTo,t.curTo,acc.cur,rr);
  return s;
}
const balance=(db,acc)=>round(db.tx.reduce((s,t)=>s+effect(t,acc,db.settings.rates),acc.initial));
const total=(db,cur)=>db.accounts.reduce((s,a)=>s+conv(balance(db,a),a.cur,cur,db.settings.rates),0);
const inCur=(db,t,cur)=>conv(t.amount,t.cur,cur,t.rates||db.settings.rates);
function step(date,freq,anchor){
  const [y,m,d]=date.split('-').map(Number);
  if(freq==='week')return iso(new Date(y,m-1,d+7));
  const ny=freq==='year'?y+1:y,nm=freq==='year'?m-1:m;
  const last=new Date(ny,nm+1,0).getDate();
  return iso(new Date(ny,nm,Math.min(anchor||d,last)));
}
function runRecurring(db,now){
  let n=0;
  for(const r of db.recurring){
    while(r.active&&r.next<=now&&n<500){
      const id=r.id+'d'+r.next.replace(/-/g,'');
      if(!db.tx.some(t=>t.id===id))db.tx.push({id,type:r.type,amount:r.amount,cur:r.cur,accountId:r.accountId,catId:r.catId,date:r.next,note:r.name,rates:{...db.settings.rates},rec:r.id});
      r.next=step(r.next,r.freq,r.day);n++;
    }
  }
  return n;
}
if(typeof module!=='undefined')module.exports={CUR,defaults,effect,balance,total,inCur,conv,step,runRecurring,iso,round};
