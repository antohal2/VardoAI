// The host resolves the profile before dispatch. Planning must never enter
// a file-producing run, even if an older composer left selections behind.
const fields=new Set(['folder','dialogId','file','model','prompt','mode','modelFamily','profile026']);
function planning(req,refs){
 if(!Object.hasOwn(req,'profile026'))return false;
 if(req.profile026!=='plan'||refs.length||req.file!==''||
    req.mode!=='result'||req.modelFamily!=='builtin'||
    Object.keys(req).some(k=>!fields.has(k))){
  throw Error('Для планирования уберите источники, вложения и инструменты. Выберите обычный ответ.');
 }
 return true;
}
function planPrompt(text){
 return 'Составь только план. Ничего не выполняй. Для каждого шага укажи действие, нужные разрешения и способ проверки результата. Выдели вопросы, которые нужно уточнить до начала работы.\n\nЗадача пользователя:\n'+text;
}
module.exports={planning,planPrompt};
