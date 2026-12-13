import {el,select,button,failure} from './surface020.mjs';
import {routes} from './navigation020.mjs';
const {request,onAppearance}=window.preferences;
const bar=document.querySelector('.bar'),stream=document.querySelector('.stream');
const tabs=['Основные','Модели','Расширения','Приватность','Ещё'];
const labels={settings:'Быстрый доступ и дополнительные параметры',provider:'Подключения текущего проекта',modules:'Модули',mcp:'MCP',skills:'Навыки',terminal:'Terminal',security:'Безопасность и разрешения',privacy:'Конфиденциальность',secrets:'Секреты',memory:'Память',resources:'Ресурсы',journal:'Журнал',improve:'Саморазвитие',recovery:'Диагностика и восстановление'};
function theme(a){const {dataset}=document.documentElement;dataset.theme=a.theme;dataset.effectiveTheme=a.effectiveTheme}
onAppearance(theme);
let revision=0;
async function draw(tab){
 const rev=++revision;const a=await request('read');if(rev!==revision)return;theme(a);
 document.querySelector('.issue').textContent='';bar.replaceChildren();stream.replaceChildren(el('h1',tab));
 for(const name of tabs){const b=button(name,()=>draw(name));if(name===tab)b.setAttribute('aria-current','page');bar.append(b)}
 if(tab==='Основные'){
  for(const [label,key,options] of [['При запуске','start',[['new','Новый чат'],['last','Последний диалог'],['overview','Обзор']]],['Оформление','theme',[['system','Системное'],['light','Светлое'],['dark','Тёмное']]]]){
   const row=el('label',label,'line');row.append(select(label,options,a[key],value=>request(key,value)));stream.append(row);
  }
 }
 if(tab==='Модели'){
  const {connections,defaultId}=await request('connections');if(rev!==revision)return;
  stream.append(el('p','Личные подключения доступны без проекта.'));
  for(const provider of ['lm','codex']){
   const row=el('div',null,'line');row.append(el('strong',provider==='lm'?'LM Studio':'Codex · подписка'));
   if(provider==='codex')row.append(button('Войти',async()=>{document.querySelector('.issue').textContent=await request('personal',{action:'login'})}));
   row.append(button('Проверить',async()=>{
    const models=await request('personal',{action:'models',provider});if(!models.length)throw Error('Нет доступных моделей');
    const model=select('Модель '+provider,models.map(x=>[x,x]),models[0],()=>{});
    row.replaceChildren(model,button('Подключить',async()=>{await request('personal',{action:'connect',provider,model:model.value});await draw(tab)},'primary'));
   }));stream.append(row);
  }
  if(connections.length){const row=el('label','По умолчанию','line');row.append(select('По умолчанию',connections.map(x=>[x.id,x.model]),defaultId,connectionId=>request('personal',{action:'default',connectionId})));stream.append(row)}
 }
 for(const id of [...routes[tab],...tab==='Расширения'?['terminal']:tab==='Ещё'?['recovery']:[]])stream.append(button(labels[id]+' ›',()=>request('route',id),'line'));
}
draw('Основные').catch(failure);
