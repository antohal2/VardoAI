// Values crossing from the host form are either booleans or members of a finite manifest enum.
const plain=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const ok=v=>{if(!v)throw Object.assign(Error('INVALID_MODULE_SETTINGS'),{code:'INVALID_MODULE_SETTINGS'})};
const same=(o,keys)=>plain(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function settingValues(fields=[],...supplied){
 ok(Array.isArray(fields)&&fields.length<=8&&supplied.length<=1);const result={};
 for(const field of fields){
  ok(plain(field));const choice=field.type==='choice';ok(same(field,['key','type','label','default',...(choice?['choices']:[])]));
  ok(typeof field.key==='string'&&/^[a-z][a-z0-9_]{0,31}$/.test(field.key)&&!(field.key in result));
  ok(typeof field.label==='string'&&field.label.trim().length>0&&field.label.length<=64&&!/[\p{C}\p{Zl}\p{Zp}]/u.test(field.label));
  if(choice){ok(Array.isArray(field.choices)&&field.choices.length>=2&&field.choices.length<=12&&new Set(field.choices).size===field.choices.length&&field.choices.every(x=>typeof x==='string'&&/^[a-z][a-z0-9_-]{0,23}$/.test(x))&&field.choices.includes(field.default))}else ok(field.type==='boolean'&&typeof field.default==='boolean');
  result[field.key]=field.default;
 }
 if(supplied.length){const [values]=supplied;ok(same(values,Object.keys(result)));for(const f of fields){const v=values[f.key];ok(f.type==='boolean'?typeof v==='boolean':f.choices.includes(v));result[f.key]=v}}
 return result;
}
