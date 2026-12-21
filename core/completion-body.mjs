export function completionBody(model,messages,tools=[],maxTokens=2048) {
  return {model,messages,stream:false,temperature:0,max_tokens:maxTokens,tools,tool_choice:tools.length ? 'auto':'none'};
}
