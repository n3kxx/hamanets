const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const loaded=api.load();
let db=loaded.data||defaults();
let view='home',month=today().slice(0,7),F={q:'',type:'',acc:'',cat:'',all:false};
const S=()=>db.settings;
function persist(){const r=api.save(db);if(r!==true)alert('Не вдалося зберегти дані: '+r)}
let syncing=false,again=false,syncT,syncState='';
const syncSoon=()=>{clearTimeout(syncT);syncT=setTimeout(syncNow,1500)};
const SYNC_ERR={INVALID_LOGIN_CREDENTIALS:'Невірна пошта або пароль',PERMISSION_DENIED:'Немає доступу: перевір правила Firestore','Missing or insufficient permissions.':'Немає доступу: перевір правила Firestore','Failed to fetch':'Немає інтернету'};
async function syncNow(){
  if(!db.sync)return;if(syncing){again=true;return}if($('#dlg').open)return;
  syncing=true;const mine=db;
  try{const n=await Cloud.sync(db,()=>db===mine&&!!db.sync);if(db===mine){runRecurring(db,today());persist();syncState='Синхронізовано о '+new Date().toTimeString().slice(0,5);if(n&&!$('#dlg').open&&!['settings'].includes(view)&&document.activeElement?.id!=='fq')render()}}
  catch(e){syncState=SYNC_ERR[e.message]||e.message}
  syncing=false;const el=$('#syncState');if(el)el.textContent=syncState;
  if(again){again=false;syncSoon()}
}
function commit(msg){persist();syncSoon();render();if(msg)toast(msg)}
let tt;function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),2200)}
const fmt=(a,c=S().display)=>new Intl.NumberFormat('uk-UA',{maximumFractionDigits:c==='ALL'?0:2,minimumFractionDigits:0}).format(a)+' '+CUR[c].s;
const cat=id=>db.categories.find(c=>c.id===id)||{name:'Без категорії',icon:'❔',color:'#8b91a7'};
const acc=id=>db.accounts.find(a=>a.id===id)||{name:'—',cur:'EUR'};
const mName=m=>{const s=new Date(m+'-01T12:00').toLocaleDateString('uk-UA',{month:'long',year:'numeric'}).replace(' р.','');return s[0].toUpperCase()+s.slice(1)};
const shift=(m,n)=>{const [y,mm]=m.split('-').map(Number);return iso(new Date(y,mm-1+n,1)).slice(0,7)};
const dName=d=>new Date(d+'T12:00').toLocaleDateString('uk-UA',{day:'numeric',month:'short',year:'numeric'});
const flow=(m,type)=>db.tx.filter(t=>t.type===type&&t.date.startsWith(m)).reduce((s,t)=>s+inCur(db,t,S().display),0);
function byCat(m,type){const o={};db.tx.filter(t=>t.type===type&&t.date.startsWith(m)).forEach(t=>o[t.catId]=(o[t.catId]||0)+inCur(db,t,S().display));return Object.entries(o).sort((a,b)=>b[1]-a[1])}
const card=(title,body,extra='')=>`<div class="card${extra.includes('data-pc')?' pc-only':''}" ${extra}>${title?`<h3>${title}</h3>`:''}${body}</div>`;
const empty=t=>`<div class="empty">${t}</div>`;
const progress=(p,color)=>`<div class="bar"><i style="width:${Math.min(100,Math.max(0,p))}%;background:${color}"></i></div>`;

/* charts */
function donut(data){
  const sum=data.reduce((s,d)=>s+d[1],0);if(!sum)return empty('Ще немає даних за цей місяць');
  let off=0;const arcs=data.map(([id,v])=>{const p=v/sum*100,c=`<circle r="15.9155" cx="21" cy="21" fill="none" stroke="${esc(cat(id).color)}" stroke-width="5" stroke-dasharray="${p} ${100-p}" stroke-dashoffset="${25-off}"><title>${esc(cat(id).name)}: ${fmt(v)}</title></circle>`;off+=p;return c}).join('');
  return `<div class="donut"><svg viewBox="0 0 42 42">${arcs}<text x="21" y="22.5" text-anchor="middle" font-size="3.6" font-weight="700">${esc(fmt(Math.round(sum)))}</text></svg><div class="grow">${data.slice(0,7).map(([id,v])=>`<div class="row"><span class="dot" style="background:${esc(cat(id).color)}"></span><span class="grow">${esc(cat(id).name)}</span><span class="muted small">${Math.round(v/sum*100)}%</span><span class="amt">${fmt(v)}</span></div>`).join('')}</div></div>`;
}
function bars(n){
  const ms=[...Array(n)].map((_,i)=>shift(month,i-n+1)),v=ms.map(m=>[flow(m,'income'),flow(m,'expense')]);
  const max=Math.max(1,...v.flat()),W=600,H=200,w=W/n;
  return `<svg class="chart" viewBox="0 0 ${W} ${H+20}">${ms.map((m,i)=>v[i].map((x,j)=>{const h=x/max*(H-6);return `<rect x="${i*w+w/2-(j?-2:18)}" y="${H-h}" width="16" height="${h}" rx="4" fill="var(--${j?'red':'green'})"><title>${mName(m)}: ${fmt(x)}</title></rect>`}).join('')+`<text x="${i*w+w/2}" y="${H+15}" text-anchor="middle">${new Date(m+'-01T12:00').toLocaleDateString('uk-UA',{month:'short'})}</text>`).join('')}</svg><div class="legend"><span><span class="dot" style="background:var(--green)"></span>Доходи</span><span><span class="dot" style="background:var(--red)"></span>Витрати</span></div>`;
}
function txRow(t){
  const c=t.type==='transfer'?{name:`${acc(t.accountId).name} → ${acc(t.toId).name}`,icon:'🔄',color:'#4aa8ff'}:t.type==='debt'?{name:'Борг',icon:'🤝',color:'#f2b544'}:cat(t.catId);
  const plus=t.type==='income'||(t.type==='debt'&&t.sign>0),tr=t.type==='transfer';
  const sub=tr?(t.cur!==t.curTo?`отримано ${fmt(t.amountTo,t.curTo)}`:''):(t.cur!==S().display?'≈ '+fmt(inCur(db,t,S().display)):'');
  return `<div class="row" data-act="tx" data-id="${t.id}" style="cursor:pointer"><div class="ico" style="background:${esc(c.color)}30">${esc(c.icon)}</div><div class="grow"><div>${esc(c.name)}${t.rec?' <span class="muted small">🔁</span>':''}</div><div class="muted small">${dName(t.date)}${tr?'':' · '+esc(acc(t.accountId).name)}${t.note?' · '+esc(t.note):''}</div></div><div class="amt ${tr?'':plus?'pos':'neg'}">${tr?'':plus?'+':'−'}${fmt(t.amount,t.cur)}<div class="muted small">${sub}</div></div></div>`;
}
const sorted=a=>[...a].sort((x,y)=>y.date.localeCompare(x.date)||y.id.localeCompare(x.id));
function budgetRows(){
  const spent=Object.fromEntries(byCat(month,'expense'));
  return db.categories.filter(c=>c.type==='expense'&&c.budget>0).map(c=>{
    const lim=conv(c.budget,c.budgetCur,S().display,S().rates),s=spent[c.id]||0,p=s/lim*100;
    return `<div class="row" data-act="cat" data-id="${c.id}" style="cursor:pointer"><div class="ico" style="background:${esc(c.color)}30">${esc(c.icon)}</div><div class="grow"><div style="display:flex;justify-content:space-between"><span>${esc(c.name)}</span><span class="small ${p>100?'neg':'muted'}">${fmt(s)} з ${fmt(lim)}</span></div>${progress(p,p>100?'var(--red)':p>80?'var(--amber)':'var(--green)')}<div class="small muted">${p>100?'Перевищено на '+fmt(s-lim):'Залишилось '+fmt(lim-s)}</div></div></div>`}).join('');
}

/* views */
const VIEWS={
 home:['🏠','Огляд',()=>{
  const inc=flow(month,'income'),exp=flow(month,'expense'),t=total(db,S().display);
  const stat=(n,v,cls='',sub='')=>card('',`<div class="muted">${n}</div><div class="big ${cls}">${v}</div><div class="small muted">${sub}</div>`);
  return `<div class="grid g4">${stat('Загальний баланс',fmt(t),'',Object.keys(CUR).filter(c=>c!==S().display).map(c=>'≈ '+fmt(conv(t,S().display,c,S().rates),c)).join(' · '))}${stat('Доходи за місяць',fmt(inc),'pos')}${stat('Витрати за місяць',fmt(exp),'neg')}${stat('Різниця',fmt(inc-exp),inc-exp<0?'neg':'pos',inc>0?`заощаджено ${Math.round((inc-exp)/inc*100)}% доходу`:'')}</div>
  <div class="grid g2">${card('Витрати за категоріями',donut(byCat(month,'expense')))}${card('Останні 6 місяців',bars(6))}</div>
  <div class="grid g2">${card('Останні операції',sorted(db.tx.filter(x=>x.date.startsWith(month))).slice(0,6).map(txRow).join('')||empty('Натисни «＋ Операція», щоб додати першу'))}${card('Бюджети',budgetRows()||empty('Задай ліміти в розділі «Бюджети»'))}</div>`}],
 tx:['📋','Операції',()=>`<div class="filters"><input id="fq" placeholder="Пошук…" value="${esc(F.q)}"><select data-f="type">${opts([['','Усі типи'],['expense','Витрати'],['income','Доходи'],['transfer','Перекази'],['debt','Борги']],F.type)}</select><select data-f="acc">${opts([['','Усі рахунки'],...db.accounts.map(a=>[a.id,a.name])],F.acc)}</select><select data-f="cat">${opts([['','Усі категорії'],...db.categories.map(c=>[c.id,c.name])],F.cat)}</select><button class="btn" data-act="period">${F.all?'Весь час':'Лише '+mName(month)}</button></div>${card('',`<div id="txlist">${txList()}</div>`)}`],
 accounts:['👛','Рахунки',()=>`<div class="filters"><button class="btn primary" data-act="acc">＋ Рахунок</button><button class="btn" data-act="transfer">🔄 Переказ / обмін</button></div><div class="grid g3">${db.accounts.map(a=>{const b=balance(db,a);return card('',`<div class="ico" style="background:var(--panel2)">${esc(a.icon)}</div><div style="margin-top:10px">${esc(a.name)}</div><div class="big ${b<0?'neg':''}">${fmt(b,a.cur)}</div><div class="small muted">${a.cur!==S().display?'≈ '+fmt(conv(b,a.cur,S().display,S().rates)):'&nbsp;'}</div>`,`data-act="acc" data-id="${a.id}" style="cursor:pointer"`)}).join('')}</div>`],
 budgets:['🎯','Бюджети',()=>`<p class="muted" style="margin-bottom:12px">Ліміт на місяць задається в категорії. Натисни на категорію, щоб змінити.</p>${card('З лімітом',budgetRows()||empty('Поки жодного ліміту'))}<div style="height:14px"></div>${card('Без ліміту',db.categories.filter(c=>c.type==='expense'&&!c.budget).map(c=>`<button class="btn sm" data-act="cat" data-id="${c.id}" style="margin:0 6px 6px 0">${esc(c.icon)} ${esc(c.name)}</button>`).join('')||empty('Усі категорії мають ліміт'))}`],
 goals:['🐷','Цілі',()=>`<div class="filters"><button class="btn primary" data-act="goal">＋ Ціль</button></div><div class="grid g3">${db.goals.map(g=>{const s=g.items.reduce((x,i)=>x+i.amount,0),p=s/g.target*100;return card('',`<b>${esc(g.name)}</b><div class="big">${fmt(s,g.cur)}</div><div class="small muted">з ${fmt(g.target,g.cur)} · ${Math.round(p)}%${g.due?' · до '+dName(g.due):''}</div>${progress(p,'var(--accent)')}<div class="actions"><button class="btn sm left" data-act="goal" data-id="${g.id}">Змінити</button><button class="btn sm" data-act="save" data-id="${g.id}">＋ Відкласти</button></div>`)}).join('')}</div>${db.goals.length?'':empty('Додай, на що відкладаєш')}`],
 recurring:['🔁','Регулярні',()=>`<div class="filters"><button class="btn primary" data-act="rec">＋ Регулярний платіж</button></div>${card('',db.recurring.map(r=>`<div class="row" data-act="rec" data-id="${r.id}" style="cursor:pointer"><div class="ico" style="background:${esc(cat(r.catId).color)}30">${esc(cat(r.catId).icon)}</div><div class="grow">${esc(r.name)}<div class="small muted">${{week:'щотижня',month:'щомісяця',year:'щороку'}[r.freq]} · наступний ${dName(r.next)}${r.active?'':' · на паузі'}</div></div><div class="amt ${r.type==='income'?'pos':'neg'}">${fmt(r.amount,r.cur)}</div></div>`).join('')||empty('Оренда, підписки, зарплата: додай раз, і вони вноситимуться самі'))}`],
 debts:['🤝','Борги',()=>`<div class="filters"><button class="btn primary" data-act="debt">＋ Борг</button></div><div class="grid g2">${[['owe','Я винен'],['owed','Мені винні']].map(([d,n])=>card(n,db.debts.filter(x=>x.dir===d).map(x=>{const left=round(x.amount-x.paid);return `<div class="row"><div class="grow" data-act="debt" data-id="${x.id}" style="cursor:pointer">${esc(x.who)}<div class="small muted">з ${fmt(x.amount,x.cur)}${x.due?' · до '+dName(x.due):''}${x.note?' · '+esc(x.note):''}</div></div><div class="amt">${left>0?fmt(left,x.cur):'✅ закрито'}</div>${left>0?`<button class="btn sm" data-act="pay" data-id="${x.id}">Погасити</button>`:''}</div>`}).join('')||empty('Пусто'))).join('')}</div>`],
 reports:['📊','Звіти',()=>{
  const prev=Object.fromEntries(byCat(shift(month,-1),'expense')),now=byCat(month,'expense'),cur=Object.fromEntries(now);
  const ids=[...new Set([...Object.keys(cur),...Object.keys(prev)])].sort((a,b)=>(cur[b]||0)-(cur[a]||0));
  const days=month===today().slice(0,7)?new Date().getDate():new Date(+month.slice(0,4),+month.slice(5),0).getDate();
  const y=month.slice(0,4),ys=t=>[...Array(12)].reduce((s,_,i)=>s+flow(`${y}-${String(i+1).padStart(2,'0')}`,t),0);
  const big=db.tx.filter(t=>t.type==='expense'&&t.date.startsWith(month)).sort((a,b)=>inCur(db,b,'EUR')-inCur(db,a,'EUR')).slice(0,5);
  return `<div class="grid g3">${card('',`<div class="muted">В середньому за день</div><div class="big">${fmt(flow(month,'expense')/days)}</div>`)}${card('',`<div class="muted">Доходи за ${y}</div><div class="big pos">${fmt(ys('income'))}</div>`)}${card('',`<div class="muted">Витрати за ${y}</div><div class="big neg">${fmt(ys('expense'))}</div>`)}</div><div class="grid">${card('12 місяців',bars(12))}</div><div class="grid g2">${card('Порівняно з минулим місяцем',ids.map(id=>{const d=(cur[id]||0)-(prev[id]||0);return `<div class="row"><span>${esc(cat(id).icon)}</span><span class="grow">${esc(cat(id).name)}</span><span class="amt">${fmt(cur[id]||0)}</span><span class="small ${d>0?'neg':'pos'}" style="width:100px;text-align:right">${d>0?'▲':'▼'} ${fmt(Math.abs(d))}</span></div>`}).join('')||empty('Немає даних'))}<div>${card('Доходи за джерелами',donut(byCat(month,'income')))}<div style="height:14px"></div>${card('Найбільші витрати',big.map(txRow).join('')||empty('Немає даних'))}</div></div>`}],
 settings:['⚙️','Налаштування',()=>`<div class="grid g2">${card('Курси валют',`<form id="rates"><label>1 € = гривень<input name="UAH" type="number" step="any" min="0.0001" value="${S().rates.UAH}" required></label><label>1 € = леків<input name="ALL" type="number" step="any" min="0.0001" value="${S().rates.ALL}" required></label><p class="small muted">Курс станом на ${dName(S().ratesDate).replace(' р.','')}. Кожна операція пам’ятає курс дня, коли її внесли. Це ринковий курс, в обміннику буде трохи інший.</p><div class="actions"><button type="button" class="btn" data-act="fetch">Оновити з інтернету</button><button class="btn primary">Зберегти</button></div></form>`)}
 ${card('Категорії',db.categories.map(c=>`<button class="btn sm" data-act="cat" data-id="${c.id}" style="margin:0 6px 6px 0">${esc(c.icon)} ${esc(c.name)}${c.type==='income'?' (дохід)':''}</button>`).join('')+`<div class="actions"><button class="btn" data-act="cat">＋ Категорія</button></div>`)}
 ${card('Вигляд і захист',`<div class="row"><span class="grow">Тема</span><button class="btn" data-act="theme">${S().theme==='dark'?'🌙 Темна':'☀️ Світла'}</button></div><div class="row pc-only"><span class="grow">Ярлик на робочому столі</span><button class="btn" data-act="shortcut">Створити</button></div><div class="row"><span class="grow">PIN-код при запуску<div class="small muted">Закриває екран, але не шифрує файл</div></span><button class="btn" data-act="pin">${S().pin?'Вимкнути':'Увімкнути'}</button></div><div class="row pc-only"><span class="grow">Нагадування внести витрати<div class="small muted">Поки програма відкрита</div></span><input type="time" id="rtime" value="${S().remindAt}"><button class="btn" data-act="remind">${S().remind?'Увімкнено':'Вимкнено'}</button></div>`)}
 ${card('Синхронізація з телефоном',db.sync?`<p>Увійдено: <b>${esc(db.sync.email)}</b></p><p class="small muted" id="syncState">${esc(syncState)}</p><div class="filters" style="margin-top:10px"><button class="btn primary" data-act="syncnow">Синхронізувати</button><button class="btn" data-act="copycfg">Скопіювати код проєкту</button><button class="btn danger" data-act="signout">Вийти</button></div>`:`<p class="small muted" style="margin-bottom:10px">Потрібен безкоштовний проєкт Firebase. Кроки є в інструкції.</p><button class="btn primary" data-act="signin">Увімкнути</button>`)}
 ${card('monobank',monoCard(),'data-pc="1"')}
 ${card('Дані',`<p class="small muted" style="margin-bottom:10px">Усе зберігається тільки на цьому ПК. Копії за останні 30 днів роботи створюються самі.</p><div class="filters"><button class="btn" data-act="csv">Експорт у CSV (Excel)</button><button class="btn" data-act="csvin">Імпорт CSV</button><button class="btn" data-act="backup">Зберегти резервну копію</button><button class="btn" data-act="restore">Відновити з копії</button><button class="btn pc-only" data-act="folder">Папка з даними</button><button class="btn danger" data-act="wipe">Видалити все</button></div>`)}</div>`]
};
const opts=(list,sel)=>list.map(([v,n])=>`<option value="${esc(v)}" ${v===sel?'selected':''}>${esc(n)}</option>`).join('');
function filtered(){const q=F.q.toLowerCase();return sorted(db.tx.filter(t=>(F.all||t.date.startsWith(month))&&(!F.type||t.type===F.type)&&(!F.acc||t.accountId===F.acc||t.toId===F.acc)&&(!F.cat||t.catId===F.cat)&&(!q||`${t.note||''} ${t.catId?cat(t.catId).name:''} ${t.amount}`.toLowerCase().includes(q))))}
function txList(){const l=filtered();return l.slice(0,500).map(txRow).join('')+(l.length>500?empty('Показано перші 500. Звузь фільтр.'):'')||empty('Нічого не знайдено')}

function render(){
  document.documentElement.dataset.theme=S().theme;
  $('#nav').innerHTML=Object.entries(VIEWS).map(([k,v])=>`<button data-view="${k}" class="${k===view?'on':''}"><span>${v[0]}</span>${v[1]}</button>`).join('');
  $('#title').textContent=VIEWS[view][1];
  $('#monthnav').innerHTML=['home','tx','budgets','reports'].includes(view)?`<button class="btn sm" data-month="-1">‹</button><b>${mName(month)}</b><button class="btn sm" data-month="1">›</button>`:'';
  $('#dispcur').innerHTML=Object.keys(CUR).map(c=>`<button data-cur="${c}" class="${c===S().display?'on':''}">${CUR[c].s} ${c}</button>`).join('');
  $('#ratesInfo').textContent=`1 € = ${S().rates.UAH.toFixed(2)} ₴ = ${S().rates.ALL.toFixed(2)} L`;
  $('#view').innerHTML=VIEWS[view][2]();
}

/* dialogs */
function modal(title,body,onOk,onDelete){
  const d=$('#dlg');
  d.innerHTML=`<h2>${title}</h2><form id="mf">${body}<div class="actions">${onDelete?'<button type="button" class="btn danger left" id="mdel">Видалити</button>':''}<button type="button" class="btn" id="mcancel">Скасувати</button><button class="btn primary">Зберегти</button></div></form>`;
  $('#mcancel').onclick=()=>d.close();
  if(onDelete)$('#mdel').onclick=()=>{if(confirm('Точно видалити?')){onDelete();d.close();commit('Видалено')}};
  $('#mf').onsubmit=e=>{e.preventDefault();if(onOk(Object.fromEntries(new FormData(e.target)))===false)return;d.close();commit('Збережено')};
  if(!d.open)d.showModal();
}
const inp=(label,name,val='',attr='')=>`<label>${label}<input name="${name}" value="${esc(val)}" ${attr}></label>`;
const sel=(label,name,list,val)=>`<label>${label}<select name="${name}">${opts(list,val)}</select></label>`;
const money=(label,name,val='')=>inp(label,name,val,'type="number" step="0.01" min="0.01" required');
const curSel=(val,name='cur')=>sel('Валюта',name,Object.entries(CUR).map(([k,v])=>[k,`${v.s} ${v.n}`]),val);
const accSel=(val,label='Рахунок',name='accountId')=>sel(label,name,db.accounts.map(a=>[a.id,`${a.name} (${CUR[a.cur].s})`]),val);
const catSel=(type,val)=>sel('Категорія','catId',db.categories.filter(c=>c.type===type).map(c=>[c.id,`${c.icon} ${c.name}`]),val);
const upsert=(list,item)=>{const i=list.findIndex(x=>x.id===item.id);i<0?list.push(item):list[i]=item};
const remove=(key,id)=>db[key]=db[key].filter(x=>x.id!==id);

function txForm(t,type){
  if(t&&t.type==='debt'){if(confirm('Видалити цей платіж по боргу?')){const d=db.debts.find(x=>x.id===t.debtId);if(d)d.paid=round(d.paid-t.paid);remove('tx',t.id);commit('Видалено')}return}
  if(!db.accounts.length)return toast('Спочатку додай рахунок');
  type=type||t?.type||'expense';
  const last=localStorage.getItem('acc'),aid=t?.accountId||(db.accounts.some(a=>a.id===last)?last:db.accounts[0].id),tr=type==='transfer';
  const tabs=`<div class="seg" style="margin-bottom:12px">${[['expense','Витрата'],['income','Дохід'],['transfer','Переказ']].map(([k,n])=>`<button type="button" data-tt="${k}" class="${k===type?'on':''}">${n}</button>`).join('')}</div>`;
  const body=tabs+`<div class="two">${money(tr?'Віддаю':'Сума','amount',t?.amount)}${tr?accSel(aid,'З рахунку'):curSel(t?.cur||acc(aid).cur)}</div>`+
    (tr?`<div class="two">${inp('Отримую (порожньо = за курсом)','amountTo',t?.amountTo,'type="number" step="0.01" min="0.01"')}${accSel(t?.toId||db.accounts.find(a=>a.id!==aid)?.id,'На рахунок','toId')}</div>`:`<div class="two">${catSel(type,t?.catId)}${accSel(aid)}</div>`)+
    `<div class="small muted" id="hint" style="margin-bottom:10px"></div>${inp('Дата','date',t?.date||today(),'type="date" required')}${inp('Нотатка','note',t?.note)}`;
  modal(t?'Операція':'Нова операція',body,v=>{
    const amount=round(+v.amount),rates=t?.rates||{...S().rates};
    const n={id:t?.id||uid(),type,amount,accountId:v.accountId,date:v.date,note:v.note.trim(),rates,rec:t?.rec};
    if(tr){if(v.toId===v.accountId){toast('Обери два різні рахунки');return false}n.toId=v.toId;n.cur=acc(v.accountId).cur;n.curTo=acc(v.toId).cur;n.amountTo=v.amountTo?round(+v.amountTo):round(conv(amount,n.cur,n.curTo,rates))}
    else{n.cur=v.cur;n.catId=v.catId}
    upsert(db.tx,n);localStorage.setItem('acc',v.accountId);month=v.date.slice(0,7);
  },t?()=>remove('tx',t.id):null);
  const f=$('#mf'),r=t?.rates||S().rates;
  f.querySelectorAll('[data-tt]').forEach(b=>b.onclick=()=>{const keep=Object.fromEntries(new FormData(f));txForm(t,b.dataset.tt);['amount','date','note'].forEach(k=>{if(keep[k])$('#mf')[k].value=keep[k]})});
  const hint=()=>{const a=+f.amount.value;const from=tr?acc(f.accountId.value).cur:f.cur.value;$('#hint').textContent=a?'≈ '+Object.keys(CUR).filter(c=>c!==from).map(c=>fmt(conv(a,from,c,r),c)).join(' · '):''};
  f.oninput=hint;
  if(!tr&&!t)f.accountId.onchange=()=>{f.cur.value=acc(f.accountId.value).cur;hint()};
  hint();f.amount.focus();
}
function accForm(a){modal(a?'Рахунок':'Новий рахунок',`${inp('Назва','name',a?.name,'required')}<div class="two">${curSel(a?.cur||'EUR')}${inp('Значок','icon',a?.icon||'💳','maxlength="4"')}</div>${inp('Початковий залишок','initial',a?.initial||0,'type="number" step="0.01" required')}`,v=>{
  if(a&&v.cur!==a.cur&&db.tx.some(t=>t.accountId===a.id||t.toId===a.id)){toast('Валюту рахунку з операціями змінити не можна');return false}
  upsert(db.accounts,{id:a?.id||uid(),name:v.name.trim(),cur:v.cur,icon:v.icon,initial:round(+v.initial)})},
  a?()=>{if(db.tx.some(t=>t.accountId===a.id||t.toId===a.id)||db.recurring.some(r=>r.accountId===a.id))return alert('На рахунку є операції або регулярні платежі. Спершу прибери їх.');remove('accounts',a.id)}:null)}
function catForm(c){modal(c?'Категорія':'Нова категорія',`${inp('Назва','name',c?.name,'required')}<div class="two">${inp('Значок (Win + . для емодзі)','icon',c?.icon||'⭐','maxlength="4"')}${inp('Колір','color',c?.color||'#7c6cf6','type="color"')}</div>${c?'':sel('Тип','type',[['expense','Витрата'],['income','Дохід']],'expense')}<div class="two">${inp('Ліміт на місяць (0 = без)','budget',c?.budget||0,'type="number" step="0.01" min="0"')}${curSel(c?.budgetCur||S().display,'budgetCur')}</div>`,v=>upsert(db.categories,{id:c?.id||uid(),type:c?.type||v.type,name:v.name.trim(),icon:v.icon,color:v.color,budget:+v.budget||0,budgetCur:v.budgetCur}),c?()=>remove('categories',c.id):null)}
function goalForm(g){modal(g?'Ціль':'Нова ціль',`${inp('На що','name',g?.name,'required')}<div class="two">${money('Сума','target',g?.target)}${curSel(g?.cur||S().display)}</div>${inp('До якої дати (необов’язково)','due',g?.due,'type="date"')}`,v=>{
  if(g&&v.cur!==g.cur)g.items.forEach(i=>i.amount=round(conv(i.amount,g.cur,v.cur,S().rates)));
  upsert(db.goals,{id:g?.id||uid(),name:v.name.trim(),target:+v.target,cur:v.cur,due:v.due,items:g?.items||[]})},g?()=>remove('goals',g.id):null)}
function saveForm(g){modal('Відкласти: '+esc(g.name),`<div class="two">${inp('Сума (мінус, щоб забрати)','amount','','type="number" step="0.01" required')}${curSel(g.cur)}</div><p class="small muted">Це облік прогресу цілі. Баланс рахунків не змінюється.</p>`,v=>{g.items.push({date:today(),amount:round(conv(+v.amount,v.cur,g.cur,S().rates))})})}
function recForm(r){
  const type=r?.type||'expense';
  modal('Регулярний платіж',`${inp('Назва','name',r?.name,'required')}${r?'':sel('Тип','type',[['expense','Витрата'],['income','Дохід']],type)}<div class="two">${money('Сума','amount',r?.amount)}${curSel(r?.cur||'EUR')}</div><div class="two">${catSel(type,r?.catId)}${accSel(r?.accountId)}</div><div class="two">${sel('Як часто','freq',[['month','Щомісяця'],['week','Щотижня'],['year','Щороку']],r?.freq||'month')}${inp('Наступна дата','next',r?.next||today(),'type="date" required')}</div>${sel('Стан','active',[['1','Активний'],['','Пауза']],r&&!r.active?'':'1')}`,v=>{
    upsert(db.recurring,{id:r?.id||uid(),type:r?.type||v.type,name:v.name.trim(),amount:round(+v.amount),cur:v.cur,catId:v.catId,accountId:v.accountId,freq:v.freq,next:v.next,day:+v.next.slice(8),active:!!v.active});runRecurring(db,today())},r?()=>remove('recurring',r.id):null);
  if(!r){const f=$('#mf');f.type.onchange=()=>f.catId.innerHTML=opts(db.categories.filter(c=>c.type===f.type.value).map(c=>[c.id,`${c.icon} ${c.name}`]))}
}
function debtForm(d){modal(d?'Борг':'Новий борг',`${sel('Хто кому','dir',[['owe','Я винен'],['owed','Мені винні']],d?.dir||'owe')}${inp('Кому / хто','who',d?.who,'required')}<div class="two">${money('Сума','amount',d?.amount)}${curSel(d?.cur||S().display)}</div>${inp('Повернути до','due',d?.due,'type="date"')}${inp('Нотатка','note',d?.note)}`,v=>{
  if(d&&d.paid&&v.cur!==d.cur){toast('Є платежі, валюту змінити не можна');return false}
  upsert(db.debts,{id:d?.id||uid(),dir:v.dir,who:v.who.trim(),amount:round(+v.amount),cur:v.cur,due:v.due,note:v.note,paid:d?.paid||0})},d?()=>remove('debts',d.id):null)}
function payForm(d){const left=round(d.amount-d.paid);modal('Погашення: '+esc(d.who),`${money(`Сума, ${CUR[d.cur].s}`,'amount',left)}${sel('Рахунок','accountId',[['','Не змінювати баланс'],...db.accounts.map(a=>[a.id,a.name])],'')}`,v=>{
  const a=Math.min(left,round(+v.amount));d.paid=round(d.paid+a);
  if(v.accountId)db.tx.push({id:uid(),type:'debt',sign:d.dir==='owed'?1:-1,amount:a,paid:a,cur:d.cur,accountId:v.accountId,date:today(),note:d.who,debtId:d.id,rates:{...S().rates}})})}

/* import / export */
const COLS=['Дата','Тип','Сума','Валюта','Категорія','Рахунок','Нотатка','Отримано','Валюта отримання','Рахунок отримання'];
const TYPES={expense:'Витрата',income:'Дохід',transfer:'Переказ',debt:'Борг'};
const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s)&&isNaN(s))s="'"+s;return /[";\n\r]/.test(s)?`"${s.replace(/"/g,'""')}"`:s};
function toCsv(){return '\ufeff'+[COLS,...sorted(db.tx).map(t=>[t.date,TYPES[t.type],t.type==='debt'&&t.sign<0?-t.amount:t.amount,t.cur,t.catId?cat(t.catId).name:'',acc(t.accountId).name,t.note,t.amountTo??'',t.curTo??'',t.toId?acc(t.toId).name:''])].map(r=>r.map(cell).join(';')).join('\r\n')}
function parseCsv(s){s=s.replace(/^\ufeff/,'');const d=s.split('\n')[0].includes(';')?';':',';const rows=[[]];let c='',q=false;
  for(let i=0;i<s.length;i++){const ch=s[i];if(q){if(ch==='"'){if(s[i+1]==='"'){c+='"';i++}else q=false}else c+=ch}else if(ch==='"')q=true;else if(ch===d){rows.at(-1).push(c);c=''}else if(ch==='\n'){rows.at(-1).push(c);c='';rows.push([])}else if(ch!=='\r')c+=ch}
  rows.at(-1).push(c);return rows.filter(r=>r.some(x=>x.trim()))}
function importCsv(text){
  let n=0,skip=0;const seen=new Set(db.tx.map(t=>[t.date,t.type,t.amount,t.cur,t.note||''].join('|')));
  const getAcc=(name,cur)=>{let a=db.accounts.find(x=>x.name===name&&x.cur===cur)||db.accounts.find(x=>x.name===name)||(!name&&db.accounts.find(x=>x.cur===cur));if(!a){a={id:uid(),name:name||CUR[cur].n,cur,icon:'💳',initial:0};db.accounts.push(a)}return a};
  for(const r of parseCsv(text).slice(1)){
    let [date,tn,am,cur,cn,an,note='',to,curTo,ton]=r.map(x=>x.trim());
    const m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(date||'');if(m)date=`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    const type=Object.keys(TYPES).find(k=>TYPES[k]===tn),amount=Math.abs(parseFloat(String(am).replace(/\s/g,'').replace(',','.')));
    if(!/^\d{4}-\d\d-\d\d$/.test(date||'')||!type||type==='debt'||!(amount>0)||!CUR[cur]||(type==='transfer'&&!CUR[curTo])){skip++;continue}
    if(seen.has([date,type,amount,cur,note].join('|'))){skip++;continue}
    const t={id:uid()+n,type,amount,cur,date,note,accountId:getAcc(an,cur).id,rates:{...S().rates}};
    if(type==='transfer'){t.curTo=curTo;t.amountTo=parseFloat(String(to).replace(',','.'))||round(conv(amount,cur,curTo,S().rates));t.toId=getAcc(ton,curTo).id}
    else{let c=db.categories.find(x=>x.type===type&&x.name===cn);if(!c){c={id:uid()+'c',type,name:cn||'Інше',icon:'📦',color:'#8b91a7',budget:0,budgetCur:'EUR'};db.categories.push(c)}t.catId=c.id}
    db.tx.push(t);n++;
  }
  commit(`Імпортовано: ${n}, пропущено: ${skip}`);
}
const valid=d=>d&&d.v===1&&d.settings?.rates?.UAH>0&&d.settings.rates.ALL>0&&CUR[d.settings.display]&&['accounts','categories','tx','recurring','goals','debts'].every(k=>Array.isArray(d[k]))&&[...d.accounts,...d.categories,...d.tx,...d.recurring,...d.goals,...d.debts].every(x=>/^[a-z0-9]+$/i.test(x.id))&&d.accounts.every(a=>CUR[a.cur])&&d.tx.every(t=>CUR[t.cur]&&typeof t.amount==='number');

async function hash(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('hm:'+s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
async function updateRates(silent){
  try{const r=await api.rates();Object.assign(S().rates,r);S().ratesDate=today();persist();render();if(!silent)toast('Курси оновлено')}
  catch(e){if(!silent)toast('Не вдалося. Перевір інтернет.')}
}
function syncForm(){
  modal('Синхронізація',`<label>Код проєкту Firebase (блок firebaseConfig)<textarea name="cfg" rows="5" style="display:block;width:100%" required></textarea></label>${inp('Пошта','email','','type="email" required')}${inp('Пароль','pw','','type="password" required')}<p class="small" id="serr" style="color:var(--red)"></p>`,()=>false);
  const f=$('#mf');f.querySelector('.primary').textContent='Увійти';
  f.onsubmit=async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f)),pick=k=>(v.cfg.match(new RegExp(k+'["\']?\\s*:\\s*["\']([^"\']+)'))||[])[1];
    const cfg={apiKey:pick('apiKey'),projectId:pick('projectId')};
    if(!cfg.apiKey||!cfg.projectId)return $('#serr').textContent='Не бачу apiKey та projectId. Встав увесь блок.';
    try{db.sync=await Cloud.signIn(cfg,v.email.trim(),v.pw);$('#dlg').close();commit('Увійдено')}catch(err){$('#serr').textContent=SYNC_ERR[err.message]||err.message}};
}
let monoState='',monoBusy=false,monoWait=0;
function monoCard(){
  const m=db.mono;
  if(!m)return `<p class="small muted" style="margin-bottom:10px">Витрати з картки вноситимуться самі, поки програма відкрита. Токен візьми на api.monobank.ua (вхід за QR з застосунку моно).</p><button class="btn primary" data-act="mono">Підключити</button>`;
  return m.links.filter(l=>l.local).map(l=>`<div class="row"><span class="grow">${esc(l.label)} → ${esc(acc(l.local).name)}</span><span class="small muted">${l.done?'актуально':'підтягую історію'}</span></div>`).join('')+`<p class="small muted" id="monoState" style="margin:8px 0">${esc(monoState)}</p><button class="btn danger" data-act="monooff">Відключити</button>`;
}
function monoTokenForm(){
  modal('Підключення monobank',`${inp('Токен з api.monobank.ua','token','','type="password" required autocomplete="off"')}<p class="small muted">Зберігається тільки на цьому ПК.</p><p class="small" id="merr" style="color:var(--red)"></p>`,()=>false);
  const f=$('#mf');f.querySelector('.primary').textContent='Далі';
  f.onsubmit=async e=>{e.preventDefault();$('#merr').textContent='Перевіряю…';
    try{await api.monoToken(f.token.value);const r=await api.monoGet('/personal/client-info');
      if(r.status!==200){await api.monoToken('');$('#merr').textContent=r.status===429?'Забагато запитів. Спробуй за хвилину.':'monobank не прийняв токен.';return}
      monoLinkForm(r.body)}catch(err){$('#merr').textContent='Не вдалося. Перевір інтернет.'}};
}
function monoLinkForm(info){
  const cards=(info.accounts||[]).filter(a=>MONO_CUR[a.currencyCode]&&/^[\w-]+$/.test(a.id));
  const now=Math.floor(Date.now()/1000),d=new Date(),first=m=>Math.floor(new Date(d.getFullYear(),d.getMonth()-m,1)/1000);
  const label=a=>`${a.type==='fop'?'ФОП':'Картка '+(a.type||'')} ${(a.maskedPan?.[0]||'').slice(-4)} ${CUR[MONO_CUR[a.currencyCode]].s}`;
  modal('Які картки підтягувати',cards.map((a,i)=>sel(esc(label(a)),'c'+i,[['','Не підтягувати'],...db.accounts.filter(x=>x.cur===MONO_CUR[a.currencyCode]).map(x=>[x.id,'→ '+x.name])],'')).join('')+
    sel('З якої дати','since',[['0','З початку цього місяця'],['2','За останні 3 місяці']],'0')+
    sel('Зняття готівки записувати в','cash',[['','Як звичайну витрату'],...db.accounts.map(a=>[a.id,a.name])],'')+
    sel('Залишок рахунку','align',[['1','Підігнати під залишок картки'],['','Не чіпати']],'1')+
    '<p class="small muted">Якщо вже вносив ці витрати з картки руками, після імпорту видали дублі.</p>',v=>{
    const links=cards.map((a,i)=>({id:a.id,label:label(a),cur:MONO_CUR[a.currencyCode],local:v['c'+i],cursor:first(+v.since),done:false,align:!!v.align,balance:(a.balance-(a.creditLimit||0))/100})).filter(l=>l.local);
    if(!links.length){toast('Обери хоча б одну картку');return false}
    if(new Set(links.map(l=>l.local)).size<links.length){toast('Кожній картці потрібен окремий рахунок');return false}
    db.mono={links,cash:v.cash,seen:{}};monoState='Перші операції зараз з’являться';setTimeout(monoTick,500)});
}
async function monoTick(){
  if(!api.monoGet||!db.mono||monoBusy||$('#dlg').open||Date.now()<monoWait)return;
  const now=Math.floor(Date.now()/1000),req=monoNext(db,now);if(!req)return;
  monoBusy=true;monoWait=Date.now()+61000;const mine=db;
  try{
    const r=await api.monoGet(`/personal/statement/${req.link.id}/${req.from}/${req.to}`);
    if(db===mine&&db.mono&&!$('#dlg').open){
      if(r.status===200&&Array.isArray(r.body)){const n=monoStep(db,req,r.body,now);monoState='Оновлено о '+new Date().toTimeString().slice(0,5);persist();syncSoon();if(n){render();toast(`З monobank додано: ${n}`)}else if(view==='settings')render()}
      else monoState=r.status===401||r.status===403?'Токен більше не діє. Відключи й підключи знову.':r.status===429?'monobank просить зачекати':'Помилка monobank '+r.status;
    }
  }catch(e){monoState='Немає зв’язку з monobank'}
  monoBusy=false;const el=$('#monoState');if(el)el.textContent=monoState;
}
const find=(k,id)=>db[k].find(x=>x.id===id);
const ACT={
  tx:id=>txForm(find('tx',id)),transfer:()=>txForm(null,'transfer'),acc:id=>accForm(find('accounts',id)),cat:id=>catForm(find('categories',id)),
  goal:id=>goalForm(find('goals',id)),save:id=>saveForm(find('goals',id)),rec:id=>recForm(find('recurring',id)),debt:id=>debtForm(find('debts',id)),pay:id=>payForm(find('debts',id)),
  signin:syncForm,syncnow:()=>syncNow().then(()=>toast(syncState)),
  signout:()=>{if(confirm('Вимкнути синхронізацію на цьому пристрої? Дані тут залишаться.')){delete db.sync;commit()}},
  copycfg:()=>navigator.clipboard.writeText(`apiKey: "${db.sync.cfg.apiKey}", projectId: "${db.sync.cfg.projectId}"`).then(()=>toast('Скопійовано')),
  mono:monoTokenForm,monooff:()=>{if(confirm('Відключити monobank? Уже внесені операції залишаться.')){api.monoToken('');delete db.mono;commit('Відключено')}},
  period:()=>{F.all=!F.all;render()},theme:()=>{S().theme=S().theme==='dark'?'light':'dark';commit()},fetch:()=>updateRates(),
  folder:()=>api.openFolder(),shortcut:()=>toast(api.shortcut()?'Ярлик створено':'Не вдалося створити ярлик'),
  remind:()=>{S().remind=!S().remind;commit()},
  pin:()=>{if(S().pin){if(confirm('Вимкнути PIN?')){S().pin=null;commit()}return}
    modal('Новий PIN',inp('4–8 цифр','p','','type="password" pattern="[0-9]{4,8}" required')+inp('Ще раз','p2','','type="password" required'),v=>{if(v.p!==v.p2){toast('PIN не збігається');return false}hash(v.p).then(h=>{S().pin=h;commit('PIN увімкнено')})})},
  csv:async()=>{if(await api.exportFile(`finance-${today()}.csv`,toCsv()))toast('Збережено')},
  csvin:async()=>{const t=await api.importFile('csv');if(t)importCsv(t)},
  backup:async()=>{if(await api.exportFile(`hamanets-backup-${today()}.json`,JSON.stringify({...db,sync:undefined})))toast('Копію збережено')},
  restore:async()=>{const t=await api.importFile('json');if(!t)return;let d;try{d=JSON.parse(t)}catch(e){}if(!valid(d))return alert('Це не схоже на копію Гаманця.');if(confirm('Замінити всі поточні дані даними з копії?'+(db.sync?' Зміни підуть і на інші пристрої.':''))){d.sync=db.sync;d.mono=db.mono;db=d;commit('Відновлено')}},
  wipe:()=>{if(confirm('Видалити всі операції, рахунки та цілі?')&&confirm(db.sync?'Дані зникнуть і на телефоні. Продовжити?':'Це остаточно. Продовжити?')){db={...defaults(),sync:db.sync};commit('Дані видалено')}}
};
document.addEventListener('click',e=>{
  if(e.target.closest('dialog'))return;
  const v=e.target.closest('[data-view]'),m=e.target.closest('[data-month]'),c=e.target.closest('[data-cur]'),a=e.target.closest('[data-act]');
  if(v){view=v.dataset.view;render()}else if(m){month=shift(month,+m.dataset.month);render()}else if(c){S().display=c.dataset.cur;commit()}else if(a)ACT[a.dataset.act](a.dataset.id);
});
document.addEventListener('input',e=>{if(e.target.id==='fq'){F.q=e.target.value;$('#txlist').innerHTML=txList()}});
document.addEventListener('change',e=>{if(e.target.dataset.f){F[e.target.dataset.f]=e.target.value;render()}if(e.target.id==='rtime'&&e.target.value){S().remindAt=e.target.value;S().lastReminder='';persist()}});
document.addEventListener('submit',e=>{if(e.target.id==='rates'){e.preventDefault();S().rates.UAH=+e.target.UAH.value;S().rates.ALL=+e.target.ALL.value;S().ratesDate=today();commit('Курси збережено')}});
$('#add').onclick=()=>txForm();
document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.code==='KeyN'&&$('#lock').hidden&&!$('#dlg').open){e.preventDefault();txForm()}});
setInterval(()=>{
  const now=new Date().toTimeString().slice(0,5),d=today();
  if(runRecurring(db,d))commit('Додано регулярні платежі');
  if(S().remind&&S().lastReminder!==d&&now>=S().remindAt){S().lastReminder=d;persist();if(!db.tx.some(t=>t.date===d))api.notify('Гаманець','Внеси сьогоднішні витрати')}
},30000);
function lock(){const l=$('#lock');l.hidden=false;l.innerHTML='<form><h2>🔒 Гаманець</h2><input type="password" placeholder="PIN" autofocus><button class="btn primary">Відкрити</button></form>';
  l.querySelector('form').onsubmit=async e=>{e.preventDefault();const i=l.querySelector('input');if(await hash(i.value)===S().pin){l.hidden=true;l.innerHTML=''}else{i.value='';toast('Невірний PIN')}};l.querySelector('input').focus()}
const added=runRecurring(db,today());
if(!loaded.broken)persist();
render();
if(S().pin)lock();
if(loaded.restored)alert('Файл даних був пошкоджений. Відновлено з копії '+loaded.restored);
if(loaded.broken)alert('Файл даних пошкоджений, копій немає. Оригінал збережено в папці з даними.');
if(added)toast(`Додано регулярних платежів: ${added}`);
syncNow();setInterval(syncNow,60000);
setTimeout(monoTick,3000);setInterval(monoTick,10000);
addEventListener('focus',syncSoon);addEventListener('online',syncSoon);document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncSoon()});
