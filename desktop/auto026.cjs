// Each launch is explicit. Never infer a new launch from persisted status.
async function advance({folder,id,rev,steps,execute,current,refresh}){
 const command=(op,rev)=>steps.command(folder,{id,op,rev});
 let plan=command('view');
 if(plan.rev!==rev||plan.state!=='ready')throw Error('Для автозапуска нужен утверждённый план.');
 for(let count=0;count<8&&plan.state==='ready';count++){
  current();
  const step=plan.body.steps[plan.pos];
  if(step.kind&&step.kind!=='text')break;
  const ticket=command('start',plan.rev);
  const completed=await execute(ticket);
  current();
  plan=command('view');
  if(plan.rev!==ticket.rev+1||plan.state!=='review'||!completed)break;
  plan=command('accept',plan.rev);refresh();
 }
 return plan;
}
module.exports={advance};
