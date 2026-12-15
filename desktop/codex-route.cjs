// An opaque route discriminator, not a network destination. No renderer-supplied URL.
const origin='codex:subscription';
function valid(id){return typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:/+-]{0,199}$/.test(id)&&require('./chat-model.cjs').chatModel(id)}
function isCodex(route){return route?.origin===origin&&valid(route.model)}
module.exports={origin,isCodex,valid};
