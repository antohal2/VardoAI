#!/usr/bin/env python3
"""Loopback-only UI/worker fixture; NOT an authenticated production IPC server."""
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import tempfile

from b004_fixture import Core, Failure, Worker, install_fixture

ROOT = Path(__file__).resolve().parent
HOST = b'''<!doctype html><meta charset="utf-8"><title>Vardo B004 local fixture host</title>
<h1>Local fixture host</h1><p>One exact synthetic echo is pre-approved by host startup. Changed arguments are denied.</p>
<iframe id="module" sandbox="allow-scripts" src="/module/index.html" width="700" height="280"></iframe>
<pre id="receipt">Waiting for module request</pre><script src="/host.js"></script>'''
SCRIPT = b'''const frame = document.getElementById('module');
window.addEventListener('message', async event => {
  if (event.source !== frame.contentWindow || event.data?.kind !== 'fixture.invoke') return;
  const response = await fetch('/invoke', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(event.data.args)});
  const result = await response.json();
  document.getElementById('receipt').textContent = JSON.stringify(result);
  frame.contentWindow.postMessage({kind:'fixture.result',result}, '*');
});'''


def main():
    with tempfile.TemporaryDirectory(prefix='vardo-b004-ui-', dir='/Users/apetrenko/.hermes/cache/scratch') as temp:
        package = install_fixture(Path(temp))
        with Worker(package) as worker:
            core = Core()
            channel = core.bind('fixture.ui', 'synthetic-project', 'synthetic-run')
            grant = core.approve(channel, {'text': 'module screen fixture'})
            class Handler(BaseHTTPRequestHandler):
                def do_GET(self):
                    if self.path == '/':
                        data, content_type = HOST, 'text/html'
                    elif self.path == '/host.js':
                        data, content_type = SCRIPT, 'text/javascript'
                    elif self.path in ('/module/index.html', '/module/screen.js'):
                        data = (package / 'ui' / self.path.split('/')[-1]).read_bytes()
                        content_type = 'text/html' if self.path.endswith('.html') else 'text/javascript'
                    else:
                        self.send_error(404)
                        return
                    self.send_response(200)
                    self.send_header('Content-Type', content_type)
                    self.send_header('Content-Security-Policy', "default-src 'none'; script-src 'self'; frame-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'")
                    self.end_headers()
                    self.wfile.write(data)

                def do_POST(self):
                    if self.path != '/invoke' or self.headers.get('Origin') != 'http://' + self.headers.get('Host', ''):
                        self.send_error(403)
                        return
                    size = int(self.headers.get('Content-Length', 0))
                    if size > 4096:
                        self.send_error(413)
                        return
                    try:
                        args = json.loads(self.rfile.read(size))
                        result = core.invoke(channel, args, grant, executor=lambda a: worker.call('invoke', a))
                        result['receipt'] = core.receipts[-1]
                    except (Failure, ValueError) as e:
                        result = {'status': 'denied', 'reason': str(e)}
                    evidence = {'last_result': result, 'receipts': core.receipts, 'dispatches': core.dispatches}
                    (ROOT / 'evidence/b004-ui.json').write_text(json.dumps(evidence, indent=2) + '\n')
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps(result).encode())

            server = HTTPServer(('127.0.0.1', 0), Handler)
            print('http://127.0.0.1:' + str(server.server_port), flush=True)
            try:
                server.serve_forever()
            finally:
                server.server_close()


if __name__ == '__main__':
    main()
