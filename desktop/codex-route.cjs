// An opaque route discriminator, not a network destination. No renderer-supplied URL.
const origin='codex:subscription',model='gpt-6.2-sol';
function isCodex(route){return route?.origin===origin&&route.model===model}
module.exports={origin,model,isCodex};
