process.parentPort.once('message', event => {
  const port = event.ports[0];
  port.on('message', event => {
    const request = event.data;
    if (request.method === 'crash') process.exit(23);
    port.postMessage({protocolVersion:1,correlationId:request.id,status:'success',output:request.args.text});
  });
  port.start();
  process.parentPort.postMessage({status:'ready'});
});
