#!/usr/bin/env python3
"""Read-back verification of scoped bootstrap diagnostics; does not execute host/probe."""
import hashlib
import json
import pathlib
import struct
import subprocess

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / 'evidence/bootstrap-diagnostic'
ROOT = pathlib.Path('/Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf')
HOST = ROOT / 'target/debug/examples/b003_vardo'

def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

r = json.loads((OUT / 'receipt.json').read_text())
for name, h in r['evidence_sha256'].items():
    assert sha(OUT / name) == h, name
assert sha(HERE / 'bootstrap_diagnostic.py') == r['script_sha256']
assert sha(HOST) == r['host_sha256_before'] == r['host_sha256_after']
assert sha(HERE / 'runtime.sb') == r['runtime_template_sha256']
original = HERE / 'evidence/identity-derivative/runtime.sb'
assert sha(original) == r['runtime_materialized_sha256']
profile = original.read_text()
probe = ROOT / 'bootstrap-probe/b003_bootstrap_probe'
expected = profile.replace(str(HOST), str(probe))
assert (OUT / 'equivalent.sb').read_text() == expected
assert (OUT / 'no-network.sb').read_text() == '\n'.join(l for l in expected.split('\n') if not l.startswith('(allow network-'))
# Parse only signed Mach-O metadata; no loading code or following dependencies.
b = HOST.read_bytes()
magic, cpu, subtype, filetype, ncmds, sizeofcmds, flags, reserved = struct.unpack_from('<8I', b)
assert magic == 0xfeedfacf and cpu == 0x100000c and filetype == 2
assert 32 + sizeofcmds <= len(b)
position = 32
deps = []
rpaths = []
segments = []
signature_slots = []
entry = None
for _ in range(ncmds):
    cmd, size = struct.unpack_from('<II', b, position)
    assert size >= 8 and size % 8 == 0 and position + size <= 32 + sizeofcmds
    if cmd == 0x19:
        name, vm, vmsize, offset, length = struct.unpack_from('<16s4Q', b, position + 8)
        assert offset + length <= len(b)
        segments.append({'name': name.rstrip(b'\0').decode(), 'fileoff': offset, 'filesize': length})
    if cmd in (0xc, 0x18 | 0x80000000, 0x1f | 0x80000000, 0x23 | 0x80000000):
        start = struct.unpack_from('<I', b, position + 8)[0]
        assert 24 <= start < size
        dep = b[position + start:position + size].split(b'\0', 1)[0].decode()
        assert dep.startswith(('/System/', '/usr/lib/')), dep
        deps.append(dep)
    if cmd == (0x1c | 0x80000000):
        rpaths.append(True)
    if cmd == 0x1d:
        off, length = struct.unpack_from('<II', b, position + 8)
        assert off + length <= len(b)
        signature_magic, signature_length, slot_count = struct.unpack_from('>III', b, off)
        assert signature_magic == 0xfade0cc0 and signature_length <= length
        assert 12 + slot_count * 8 <= signature_length
        signature_slots = []
        for i in range(slot_count):
            slot, slot_offset = struct.unpack_from('>II', b, off + 12 + i * 8)
            assert slot_offset + 8 <= signature_length
            _, slot_length = struct.unpack_from('>II', b, off + slot_offset)
            assert slot_offset + slot_length <= signature_length
            signature_slots.append(slot)
    if cmd == (0x28 | 0x80000000):
        entry = struct.unpack_from('<Q', b, position + 8)[0]
        assert entry < len(b)
    position += size
assert position == 32 + sizeofcmds
assert entry is not None and not rpaths
crash = json.loads((OUT / 'original-crash-selective.json').read_text())
probe_crashes = [json.loads((OUT / n).read_text()) for n in r['probe_crash_reports']]
assert probe_crashes, 'no independent crash collected'
for c in probe_crashes:
    assert c['termination'] == crash['termination']
    assert c['threads'] == crash['threads']
assert all(s['returncode'] == -6 and not s['main_marker'] for s in r['steps'] if s['name'] in ('probe-equivalent', 'probe-no-network'))
# Read-only Apple loader signature check; never executes it.
p = subprocess.run(['/usr/bin/codesign', '--verify', '--strict', '--verbose=4', '/usr/lib/dyld'],
                   capture_output=True, timeout=30, env={'PATH': '/usr/bin:/bin', 'HOME': str(ROOT / 'home')})
(OUT / 'system-dyld-signature-verify.log').write_bytes(p.stdout + p.stderr)
summary = {'result': 'PASS_EVIDENCE_CHECKS_NOT_RUNTIME', 'arch': 'arm64', 'host_bytes': len(b),
           'load_commands': ncmds, 'load_command_bounds': 'PASS', 'segment_file_bounds': 'PASS',
           'signature_blob_bounds': 'PASS', 'entrypoint_file_bounds': 'PASS',
           'embedded_signature_slots': signature_slots,
           'xml_or_der_entitlements_present': any(slot in (5, 7) for slot in signature_slots),
           'direct_dylibs': deps, 'all_direct_dylibs_system_absolute': True, 'rpaths': [],
           'system_dyld_codesign_returncode': p.returncode,
           'probe_crashes_with_identical_termination_and_stack': len(probe_crashes),
           'profile_equivalence_and_stricter_subset': 'PASS', 'all_archived_hashes': 'PASS',
           'dependency_runtime_resolution_and_shared_cache_integrity': 'NOT_VERIFIED',
           'limitation': 'Static bounds/signature/import checks do not prove complete semantic Mach-O validity, transitive shared-cache integrity or successful runtime resolution.',
           'B003': 'OPEN', 'supported_restriction_preserving_fix': 'NOT_ESTABLISHED',
           'host_retry': 'NOT_RUN_NO_SUPPORTED_FIX'}
summary['artifact_sha256'] = {p.name: sha(p) for p in sorted(OUT.iterdir()) if p.is_file() and p.name != 'verification.json'}
summary['verifier_sha256'] = sha(pathlib.Path(__file__))
(OUT / 'verification.json').write_text(json.dumps(summary, indent=2)+'\n')
print(json.dumps(summary, indent=2))
