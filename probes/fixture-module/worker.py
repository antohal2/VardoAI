"""Trusted synthetic executable; no ambient user context required."""
import json
import sys

print('fixture diagnostic', file=sys.stderr, flush=True)
for line in sys.stdin:
    request = json.loads(line)
    method = request['method']
    if method == 'crash':
        sys.exit(23)
    result = {'protocolVersion': 1, 'correlationId': request['messageId']}
    if method == 'invoke':
        result.update(status='success', output=request['args']['text'])
    elif method == 'shutdown':
        result['status'] = 'stopping'
    else:
        result['status'] = 'ready'
    print(json.dumps(result), flush=True)
    if method == 'shutdown':
        break
