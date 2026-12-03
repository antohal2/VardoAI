#!/usr/bin/env python3
"""Authorized identity-only derivative of the pinned B003 source. No cargo update.

Only source-less lock package versions are changed to the unmodified manifest's
workspace version. Original archive/lock are retained; all graph edges and all
external package fields must compare exactly before Cargo may run --locked.
"""
import argparse
import collections
import difflib
import hashlib
import json
import pathlib
import re
import tarfile
try:
    import tomllib
except ImportError:
    import tomli as tomllib
import run as pristine

HERE = pathlib.Path(__file__).resolve().parent
EVIDENCE = HERE / 'evidence' / 'identity-derivative'


def normalize_lock(text, versions):
    chunks = text.split('[[package]]')
    seen = set()
    for i in range(1, len(chunks)):
        pkg = tomllib.loads('[[package]]' + chunks[i])['package'][0]
        if 'source' not in pkg:
            name = pkg['name']
            if name not in versions or pkg['version'] != '0.0.0' or name in seen:
                raise ValueError('unexpected source-less package identity: ' + name)
            seen.add(name)
            chunks[i], count = re.subn(r'^version = "0\.0\.0"$',
                                      'version = "' + versions[name] + '"',
                                      chunks[i], flags=re.M)
            assert count == 1
    assert seen == set(versions), 'manifest/lock local package set mismatch'
    return '[[package]]'.join(chunks)


def verify_graph(before, after, versions):
    a, b = tomllib.loads(before), tomllib.loads(after)
    assert {k: v for k, v in a.items() if k != 'package'} == {k: v for k, v in b.items() if k != 'package'}
    assert len(a['package']) == len(b['package'])
    internal = {p['name'] for p in a['package'] if 'source' not in p}
    assert internal == set(versions)
    transformed = []
    for p in a['package']:
        q = dict(p)
        if 'source' not in q:
            assert q['version'] == '0.0.0'
            q['version'] = versions[q['name']]
        # Dependency strings are deliberately NOT rewritten. This particular
        # lock has unqualified, unique names for all local dependency targets.
        transformed.append(q)
    assert transformed == b['package'], 'change exceeds exact local version fields'

    def edges(packages, normalize):
        def identity(p):
            version = versions[p['name']] if normalize and 'source' not in p else p['version']
            return (p['name'], version, p.get('source', 'workspace'))
        result = []
        for p in packages:
            for dep in p.get('dependencies', []):
                match = re.fullmatch(r'([^ ]+)(?: ([^ ]+))?(?: \((.+)\))?', dep)
                assert match, 'unknown edge syntax: ' + dep
                name, version, source = match.groups()
                candidates = [q for q in packages if q['name'] == name
                              and (version is None or q['version'] == version)
                              and (source is None or q.get('source') == source)]
                assert len(candidates) == 1, 'ambiguous/unresolved dependency: ' + dep
                result.append((identity(p), identity(candidates[0])))
        return sorted(result)
    old_edges, new_edges = edges(a['package'], True), edges(b['package'], False)
    assert old_edges == new_edges, 'resolved graph differs'
    external_a = [p for p in a['package'] if 'source' in p]
    external_b = [p for p in b['package'] if 'source' in p]
    assert external_a == external_b
    canonical = json.dumps(new_edges, separators=(',', ':')).encode()
    return {'packages': len(b['package']), 'workspace_identities_normalized': len(internal),
            'external_packages_unchanged': len(external_a),
            'registry_checksums_unchanged': sum('checksum' in p for p in external_a),
            'git_sources_revisions_unchanged': [p['source'] for p in external_a if p['source'].startswith('git+')],
            'dependency_edges_unchanged': len(new_edges),
            'external_target_edges_unchanged': sum(edge[1][2] != 'workspace' for edge in new_edges),
            'normalized_resolved_graph_sha256': hashlib.sha256(canonical).hexdigest(),
            'all_nonidentity_fields_exactly_equal': True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scratch', required=True, type=pathlib.Path)
    parser.add_argument('--timeout', type=int, default=1200)
    parser.add_argument('--prepare-only', action='store_true')
    args = parser.parse_args()
    root = args.scratch.resolve()
    assert pristine.SCRATCH_ROOT in root.parents and root.name.startswith('b003-rust-')
    archive = root / 'source.tar.gz'
    pristine.verify_hash(archive, pristine.ARCHIVE_SHA256)
    env = pristine.clean_env(root)
    for name in ('home', 'tmp'):
        (root / name).mkdir(exist_ok=True)
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    old_receipt_path = EVIDENCE / 'receipt.json'
    old_host_sha256 = (json.loads(old_receipt_path.read_text()).get('host_sha256')
                       if old_receipt_path.exists() else None)
    derivative = root / 'identity-derivative'
    derivative.mkdir(exist_ok=True)
    with tarfile.open(archive, 'r:gz') as package:
        for m in package.getmembers():
            assert derivative in (derivative / m.name).resolve().parents
            if m.issym() or m.islnk():
                assert not pathlib.Path(m.linkname).is_absolute()
        if not (derivative / ('codex-' + pristine.COMMIT)).exists():
            package.extractall(derivative)
        source = derivative / ('codex-' + pristine.COMMIT)
        original = {}
        for m in package.getmembers():
            if m.isfile():
                relative = str(pathlib.Path(m.name).relative_to('codex-' + pristine.COMMIT))
                original[relative] = hashlib.sha256(package.extractfile(m).read()).hexdigest()
        lock_member = package.getmember('codex-' + pristine.COMMIT + '/codex-rs/Cargo.lock')
        lock_original = package.extractfile(lock_member).read()
    w = source / 'codex-rs'
    lock = w / 'Cargo.lock'
    manifest = tomllib.loads((w / 'Cargo.toml').read_text())
    version = manifest['workspace']['package']['version']
    versions = {}
    for m in w.rglob('Cargo.toml'):
        p = tomllib.loads(m.read_text()).get('package')
        if p:
            assert p['version'] == {'workspace': True}, 'unexpected explicit local version'
            assert p['name'] not in versions
            versions[p['name']] = version
    normalized = normalize_lock(lock_original.decode(), versions)
    graph = verify_graph(lock_original.decode(), normalized, versions)
    if lock.read_bytes() not in (lock_original, normalized.encode()):
        raise ValueError('refuse unrecognized derivative lock')
    lock.write_text(normalized)
    (EVIDENCE / 'Cargo.lock.pristine').write_bytes(lock_original)
    (EVIDENCE / 'Cargo.lock.normalized').write_text(normalized)
    (EVIDENCE / 'Cargo.toml.pristine').write_bytes((w / 'Cargo.toml').read_bytes())
    (EVIDENCE / 'Cargo.lock.identity-only.diff').write_text(''.join(difflib.unified_diff(
        lock_original.decode().splitlines(True), normalized.splitlines(True),
        fromfile='pristine/codex-rs/Cargo.lock', tofile='identity-derivative/codex-rs/Cargo.lock')))
    receipt = {'commit': pristine.COMMIT, 'archive_sha256': pristine.ARCHIVE_SHA256,
               'derivative': str(source), 'toolchain': pristine.TOOLCHAIN,
               'runtime_status': 'NOT_RUN', 'steps': [], 'graph': graph,
               'lock_pristine_sha256': hashlib.sha256(lock_original).hexdigest(),
               'lock_normalized_sha256': pristine.digest(lock),
               'manifest_sha256': pristine.digest(w / 'Cargo.toml'),
               'diff_sha256': pristine.digest(EVIDENCE / 'Cargo.lock.identity-only.diff')}

    def preserve():
        differences = [p for p, h in original.items() if pristine.digest(source / p) != h]
        assert differences == ['codex-rs/Cargo.lock'], differences
        pristine.verify_hash(lock, receipt['lock_normalized_sha256'])
        pristine.verify_hash(root / ('codex-' + pristine.COMMIT) / 'codex-rs/Cargo.lock',
                             receipt['lock_pristine_sha256'])
        receipt['original_regular_files'] = len(original)
        receipt['changed_original_files'] = differences
        receipt['source_manifest_sha256'] = hashlib.sha256(json.dumps(original, sort_keys=True).encode()).hexdigest()
        receipt['evidence_sha256'] = {p.name: pristine.digest(p) for p in EVIDENCE.iterdir()
                                      if p.is_file() and p.name != 'receipt.json'}
        (EVIDENCE / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')

    def step(argv, name, cwd=w, timeout=args.timeout):
        result = pristine.run_command(argv, cwd, env, EVIDENCE / name, timeout)
        receipt['steps'].append(result)
        preserve()
        return result['returncode'] == 0 and result['status'] == 'EXITED'

    preserve()
    if args.prepare_only:
        print(json.dumps(receipt, indent=2))
        return 0
    cargo = str(root / 'cargo/bin/cargo')
    if not step([str(root / 'cargo/bin/rustc'), '--version', '--verbose'], 'rust-version.log'):
        return 2
    # The unmodified manifests/library must BUILD with the identity-only lock,
    # before the host is even copied into the derivative source.
    if not step([cargo, 'build', '--locked', '-p', 'codex-core', '--lib'], 'baseline-build.log'):
        receipt['runtime_status'] = 'BLOCKED_DERIVATIVE_BASELINE_BUILD'
    else:
        examples = w / 'core/examples'
        examples.mkdir(exist_ok=True)
        host = examples / 'b003_vardo.rs'
        assert not host.exists() or pristine.digest(host) in (pristine.digest(HERE / 'host.rs'), old_host_sha256), 'unrecognized existing host source'
        host.write_bytes((HERE / 'host.rs').read_bytes())
        if not step([cargo, 'check', '--locked', '-p', 'codex-core', '--example', 'b003_vardo'], 'host-check.log'):
            receipt['runtime_status'] = 'BLOCKED_HOST_TYPECHECK'
        elif not step([cargo, 'build', '--locked', '-p', 'codex-core', '--example', 'b003_vardo'], 'host-build.log'):
            receipt['runtime_status'] = 'BLOCKED_HOST_BUILD'
        else:
            profile = (HERE / 'runtime.sb').read_text().replace('@SCRATCH@', str(root))
            (EVIDENCE / 'runtime.sb').write_text(profile)
            ran = step(['/usr/bin/sandbox-exec', '-f', str(EVIDENCE / 'runtime.sb'),
                        str(root / 'target/debug/examples/b003_vardo')], 'runtime.log', root / 'home', 120)
            markers = []
            for line in (EVIDENCE / 'runtime.log').read_text(errors='replace').splitlines():
                try:
                    markers.append(json.loads(line))
                except ValueError:
                    pass
            passed = any(m.get('result') == 'PASS_SYNTHETIC_PROBES' for m in markers if isinstance(m, dict))
            receipt['runtime_status'] = 'PASS_SYNTHETIC_PROBES' if ran and passed else 'FAILED_OR_BLOCKED_RUNTIME'
    receipt['host_sha256'] = pristine.digest(HERE / 'host.rs')
    receipt['driver_sha256'] = pristine.digest(__file__)
    preserve()
    print(json.dumps({'status': receipt['runtime_status'], 'receipt': str(EVIDENCE / 'receipt.json')}))
    return 0 if receipt['runtime_status'] == 'PASS_SYNTHETIC_PROBES' else 2

if __name__ == '__main__':
    raise SystemExit(main())
