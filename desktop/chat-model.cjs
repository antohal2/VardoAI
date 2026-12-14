// Unknown names are not evidence of incompatibility (OpenAI /models has no capability guarantee).
exports.chatModel=id=>typeof id==='string'&&!/(?:^|[\s/_.:-])(?:embed(?:ding)?s?|rerank(?:er)?)(?:$|[\s/_.:-])/i.test(id);
