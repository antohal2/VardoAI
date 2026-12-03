#!/usr/bin/env python3
"""Read-only host inspection and two isolated benign bootstrap controls.

Never launches the host, alters its signature/profile, or reads credentials.
Only compiles a fixed puts-only C probe; no Cargo or dependency operations.
"""
import datetime
import hashlib
import json
import pathlib
import re
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
ROOT = pathlib.Path('/Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf')
HOST = ROOT / 'target/debug/examples/b003_vardo'
OUT = HERE / 'evidence/bootstrap-diagnostic'
EXPECTED_HOST = '12b6a21760560a502b2d6c0eab58db363b5a92a9d0bd2eeed39c957a2e934370'
IPS = pathlib.Path('/Users/apetrenko/Library/Logs/DiagnosticReports/b003_vardo-2026-12-03-102839.ips')
EXPECTED_IPS = '0784c610fd29296a1507d1933cd185756eced071dc4c7b3fe20ce2bb969f8e4c'


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def redact(s):
    s = str(s).replace(str(ROOT), '<SCRATCH>').replace('/Users/apetrenko', '<HOME>')
    s = re.sub(r'\b[A-Fa-f0-9]{8}(?:-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}\b', '<UUID>', s)
    s = re.sub(r'(?i)(Bearer\s+|(?:token|password|secret|api_key)\s*[=:]\s*)[^\s,;]+', r'\1<REDACTED>', s)
    return s


def crash_subset(path):
    raw = path.read_bytes()
    decoder = json.JSONDecoder()
    text = raw.decode()
    _, end = decoder.raw_decode(text)
    data, _ = decoder.raw_decode(text[end:].lstrip())
    selected = {k: data[k] for k in ('procName', 'cpuType', 'osVersion', 'exception', 'termination',
                                    'faultingThread', 'asi', 'ktriageinfo', 'dyldErrorString',
                                    'codeSigningFlags', 'codeSigningValidationCategory',
                                    'codeSigningTrustLevel', 'sip') if k in data}
    selected['threads'] = [{'triggered': t.get('triggered'),
                            'frames': [{k: f[k] for k in ('symbol', 'symbolLocation', 'imageIndex') if k in f}
                                       for f in t.get('frames', [])]}
                           for t in data.get('threads', []) if t.get('triggered')]
    selected['usedImages'] = [{k: img[k] for k in ('name', 'path', 'arch', 'size', 'source') if k in img}
                              for img in data.get('usedImages', [])]
    selected['source_sha256'] = hashlib.sha256(raw).hexdigest()
    selected['source_filename'] = path.name
    selected['omitted'] = 'All other fields, user IDs, machine IDs, addresses, registers, environment and unrelated reports.'
    return json.loads(redact(json.dumps(selected)))


def main():
    assert digest(HOST) == EXPECTED_HOST, 'same-host hash mismatch; stop'
    assert digest(IPS) == EXPECTED_IPS, 'original crash hash mismatch; stop'
    assert not OUT.exists(), 'preserve prior evidence: output already exists'
    OUT.mkdir()
    probe_dir = ROOT / 'bootstrap-probe'
    assert not probe_dir.exists(), 'preserve prior probe'
    probe_dir.mkdir()
    env = {'HOME': str(ROOT / 'home'), 'CODEX_HOME': str(ROOT / 'home/.codex'),
           'TMPDIR': str(ROOT / 'tmp'), 'PATH': '/usr/bin:/bin:/usr/sbin:/sbin', 'LANG': 'en_US.UTF-8'}
    receipt = {'utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
               'host_sha256_before': digest(HOST), 'host_executed': False,
               'steps': [], 'scope': 'No Cargo, host rebuild, signing change, credential read, CLI/auth operation or unrestricted launch.'}
    def command(name, argv, timeout=30):
        start = time.monotonic()
        try:
            p = subprocess.run(argv, cwd=ROOT / 'home', env=env, capture_output=True, timeout=timeout)
            result = {'returncode': p.returncode, 'status': 'EXITED'}
            output = p.stdout + p.stderr
        except subprocess.TimeoutExpired as e:
            result = {'returncode': None, 'status': 'TIMEOUT'}
            output = (e.stdout or b'') + (e.stderr or b'')
        text = redact(output.decode(errors='replace'))
        (OUT / (name + '.log')).write_text(text)
        result.update(name=name, argv=[redact(a) for a in argv], seconds=round(time.monotonic()-start, 3),
                      log_sha256=digest(OUT / (name + '.log')))
        receipt['steps'].append(result)
        return result, text
    (OUT / 'original-crash-selective.json').write_text(json.dumps(crash_subset(IPS), indent=2)+'\n')
    for name, argv in [
        ('host-file', ['/usr/bin/file', str(HOST)]),
        ('host-macho-header', ['/usr/bin/otool', '-hv', str(HOST)]),
        ('host-load-commands', ['/usr/bin/otool', '-l', str(HOST)]),
        ('host-dependencies', ['/usr/bin/otool', '-L', str(HOST)]),
        ('host-signature', ['/usr/bin/codesign', '-d', '--verbose=4', str(HOST)]),
        ('host-signature-verify', ['/usr/bin/codesign', '--verify', '--strict', '--verbose=4', str(HOST)]),
        ('host-entitlements', ['/usr/bin/codesign', '-d', '--entitlements', ':-', str(HOST)]),
        ('host-xattr-names', ['/usr/bin/xattr', str(HOST)]),
    ]:
        command(name, argv)
    profile = (HERE / 'runtime.sb').read_text().replace('@SCRATCH@', str(ROOT))
    materialized = HERE / 'evidence/identity-derivative/runtime.sb'
    assert profile == materialized.read_text(), 'original materialization drift'
    receipt['runtime_template_sha256'] = digest(HERE / 'runtime.sb')
    receipt['runtime_materialized_sha256'] = digest(materialized)
    probe = probe_dir / 'b003_bootstrap_probe'
    source = '#include <stdio.h>\nint main(void) { return puts("B003_BENIGN_MAIN_REACHED") < 0; }\n'
    (OUT / 'bootstrap-probe.c').write_text(source)
    (probe_dir / 'bootstrap-probe.c').write_text(source)
    compiled, _ = command('probe-compile', ['/usr/bin/clang', '-arch', 'arm64', '-O0',
                                          str(probe_dir / 'bootstrap-probe.c'), '-o', str(probe)], 60)
    if compiled['returncode'] == 0:
        command('probe-dependencies', ['/usr/bin/otool', '-L', str(probe)])
        command('probe-signature-verify', ['/usr/bin/codesign', '--verify', '--strict', '--verbose=4', str(probe)])
        receipt['probe_sha256'] = digest(probe)
        for name in ('equivalent', 'no-network'):
            p = profile.replace(str(HOST), str(probe))
            assert p.count(str(probe)) == 1 and str(HOST) not in p
            if name == 'no-network':
                p = '\n'.join(line for line in p.split('\n') if not line.startswith('(allow network-'))
            # Exact executable substitution only; second class removes grants.
            (OUT / (name + '.sb')).write_text(p)
            result, text = command('probe-' + name, ['/usr/bin/sandbox-exec', '-f', str(OUT / (name + '.sb')), str(probe)])
            result['main_marker'] = 'B003_BENIGN_MAIN_REACHED' in text
        # Only process-specific reports from these fixed probe launches.
        time.sleep(3)
        reports = list(IPS.parent.glob('b003_bootstrap_probe-*.ips'))
        receipt['probe_crash_reports'] = []
        for path in sorted(reports):
            if path.stat().st_mtime >= datetime.datetime.fromisoformat(receipt['utc']).timestamp():
                out = OUT / (path.stem + '.selective.json')
                out.write_text(json.dumps(crash_subset(path), indent=2)+'\n')
                receipt['probe_crash_reports'].append(out.name)
    receipt['host_sha256_after'] = digest(HOST)
    assert receipt['host_sha256_after'] == EXPECTED_HOST
    assert digest(HERE / 'runtime.sb') == receipt['runtime_template_sha256']
    assert digest(materialized) == receipt['runtime_materialized_sha256']
    receipt['evidence_sha256'] = {p.name: digest(p) for p in sorted(OUT.iterdir()) if p.is_file()}
    receipt['script_sha256'] = digest(pathlib.Path(__file__))
    (OUT / 'receipt.json').write_text(json.dumps(receipt, indent=2)+'\n')
    print(json.dumps(receipt, indent=2))


if __name__ == '__main__':
    main()
