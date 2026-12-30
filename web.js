// Phone/web version: the same interface the desktop preload provides.
if(!window.api){
  document.documentElement.classList.add('web');
  const KEY='hamanets-data';
  window.api={
    load(){const s=localStorage.getItem(KEY);if(!s)return {data:null};try{return {data:JSON.parse(s)}}catch(e){localStorage.setItem(KEY+'-broken',s);return {data:null,broken:true}}},
    save(d){try{localStorage.setItem(KEY,JSON.stringify(d));return true}catch(e){return e.message}},
    async exportFile(name,content){
      const file=new File([content],name,{type:name.endsWith('.csv')?'text/csv':'application/json'});
      if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file]});return true}catch(e){return false}}
      const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);return true;
    },
    importFile(ext){return new Promise(res=>{const i=document.createElement('input');i.type='file';i.accept='.'+ext;i.onchange=()=>i.files[0]?i.files[0].text().then(res):res(null);i.click()})},
    async rates(){const j=await (await fetch('https://open.er-api.com/v6/latest/EUR')).json();const UAH=Number(j.rates.UAH),ALL=Number(j.rates.ALL);if(!(UAH>0&&ALL>0))throw new Error('bad');return {UAH,ALL}},
    notify(){},openFolder(){},shortcut(){return false}
  };
  if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();
  if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js');
}
