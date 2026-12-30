// monobank import: turns statement items into wallet transactions. Runs on the PC only.
const MONO_CUR={980:'UAH',978:'EUR',8:'ALL'};
const DAY=86400,WINDOW=31*DAY;
function mccCategory(m){
  const has=(...a)=>a.includes(m),rng=(a,b)=>m>=a&&m<=b;
  if(has(5411,5412,5422,5441,5451,5462,5499))return 'c1';
  if(has(4900,4814))return 'c3';
  if(rng(5811,5814))return 'c4';
  if(has(4111,4121,4131,4784,4789,5541,5542,7523))return 'c5';
  if(has(5912,5122)||rng(8011,8099))return 'c6';
  if(has(7941,7997,5941))return 'c7';
  if(rng(5611,5699))return 'c8';
  if(has(4899,5815,5816,5817,5818,5968))return 'c11';
  if(has(7832,7922,7929)||rng(7991,7999))return 'c9';
  if(rng(3000,3999)||has(4112,4511,4722,7011))return 'c10';
  return 'c12';
}
function monoApply(db,link,item){
  const id='m'+String(item.id).replace(/[^a-z0-9]/gi,(c)=>'x'+c.charCodeAt(0));
  const acc=db.accounts.find(a=>a.id===link.local);
  if(!acc||!item.amount||db.mono.seen[id])return 0;
  db.mono.seen[id]=1;
  if(db.tx.some(t=>t.id===id))return 0;
  const rates={...db.settings.rates},out=item.amount<0,cur=link.cur;
  const amount=Math.abs(item.amount)/100,op=Math.abs(item.operationAmount??item.amount)/100;
  const opCur=MONO_CUR[item.currencyCode]&&MONO_CUR[item.currencyCode]!==cur?MONO_CUR[item.currencyCode]:null;
  const desc=String(item.description||'').replace(/\s+/g,' ').trim().slice(0,120);
  const note=desc+(opCur&&op!==amount?` (${op} ${CUR_REF[opCur].s})`:'');
  const bank={mcc:item.mcc,t:item.time,op,desc};
  const base={id,amount,cur,accountId:acc.id,date:isoRef(new Date(item.time*1000)),note,rates,bank};
  // A transfer between two of your own cards arrives as two items: join them.
  if(item.mcc===4829){
    const other=db.tx.find(t=>t.bank&&t.bank.mcc===4829&&t.type===(out?'income':'expense')&&t.accountId!==acc.id&&Math.abs(t.bank.t-item.time)<=60&&(t.bank.op===op||t.amount===op||t.bank.op===amount));
    if(other){
      const from=out?base:{...other},to=out?other:base;
      Object.assign(other,{type:'transfer',accountId:from.accountId,amount:from.amount,cur:from.cur,toId:to.accountId,amountTo:to.amount,curTo:to.cur});
      delete other.catId;return 0;
    }
  }
  const cash=db.accounts.find(a=>a.id===db.mono.cash);
  if(out&&(item.mcc===6010||item.mcc===6011)&&cash&&cash.id!==acc.id){
    const got=opCur===cash.cur?op:roundRef(convRef(amount,cur,cash.cur,rates));
    db.tx.push({...base,type:'transfer',toId:cash.id,amountTo:got,curTo:cash.cur});return 1;
  }
  const type=out?'expense':'income';
  const list=db.categories.filter(c=>c.type===type);
  // Reuse the category you last chose for the same merchant.
  const learned=[...db.tx].reverse().find(t=>t.type===type&&t.bank&&t.bank.desc===desc&&list.some(c=>c.id===t.catId));
  const wanted=learned?learned.catId:out?mccCategory(item.mcc):'c15';
  db.tx.push({...base,type,catId:(list.find(c=>c.id===wanted)||list.at(-1)||{}).id});
  return 1;
}
// Picks the next statement request. Linked cards that are furthest behind go first.
function monoNext(db,now){
  const links=db.mono.links.filter(l=>l.local&&(now-l.cursor>300||l.to));
  if(!links.length)return null;
  const link=links.sort((a,b)=>a.cursor-b.cursor)[0];
  const from=link.done?link.cursor-3*DAY:link.cursor;
  const to=link.to||Math.min(now,from+WINDOW);
  return {link,from,to};
}
function monoStep(db,req,items,now){
  const {link,to}=req;let added=0;
  for(const item of [...items].sort((a,b)=>a.time-b.time))added+=monoApply(db,link,item);
  const oldest=Math.min(...items.map(i=>i.time));
  if(items.length>=500&&oldest<to){link.end=link.end||to;link.to=oldest;return added}
  const end=link.end||to;delete link.to;delete link.end;link.cursor=end;
  if(end>=now-300){
    link.done=true;
    // Once the history is in, make the wallet balance equal to the real card balance.
    if(link.align){
      const acc=db.accounts.find(a=>a.id===link.local);
      if(acc){const moved=db.tx.reduce((s,t)=>s+effectRef(t,acc,db.settings.rates),0);acc.initial=roundRef(link.balance-moved)}
      link.align=false;
    }
  }
  return added;
}
const core=typeof module!=='undefined'?require('./core.js'):null;
const CUR_REF=core?core.CUR:CUR,isoRef=core?core.iso:iso,roundRef=core?core.round:round,convRef=core?core.conv:conv,effectRef=core?core.effect:effect;
if(typeof module!=='undefined')module.exports={monoApply,monoNext,monoStep,mccCategory};
