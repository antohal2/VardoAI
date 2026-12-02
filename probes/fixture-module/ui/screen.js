'use strict';
document.getElementById('invoke').addEventListener('click', () => {
  // No origin/project/approval assertion is sent by this untrusted screen.
  parent.postMessage({kind: 'fixture.invoke', args: {text: document.getElementById('text').value}}, '*');
});
window.addEventListener('message', event => {
  if (event.source !== parent || event.data?.kind !== 'fixture.result') return;
  document.getElementById('result').textContent = JSON.stringify(event.data.result);
});
