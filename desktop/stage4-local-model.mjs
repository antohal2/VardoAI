// Legacy project/schedule binding is to the product's fixed local LM Studio adapter.
// A catalogue obtained on navigation or for a different dialog is not authority.
import {chatModel} from './chat-model.cjs';
export function registerLocalProjectModel({bind,selected,store,listModels,refresh}){
 const catalogue=async()=>(await listModels()).filter(chatModel);
 bind('models',async(_,...args)=>{if(args.length)throw Error('INVALID_INPUT');return catalogue()});
 bind('connection',async(_,...args)=>{
  const [project,model]=args;if(args.length!==2||typeof model!=='string'||!model.trim()||model.length>200)throw Error('INVALID_INPUT');selected(project);
  const epoch=JSON.stringify(store.epochs(project));const models=await catalogue();selected(project);
  if(epoch!==JSON.stringify(store.epochs(project)))throw Error('STALE_SCOPE');if(!models.includes(model))throw Error('Выберите доступную модель LM Studio');
  store.setConnection(project,model);refresh();
 });
}
