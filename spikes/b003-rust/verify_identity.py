#!/usr/bin/env python3
"""Read-back verification of the B003 identity derivative and archive evidence.

Does not build/run Codex or access credentials. Requires Python 3.11+.
"""
import argparse
import hashlib
import json
import pathlib
import re
import tarfile
import identity_derivative as derivative
import run as pristine


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scratch', required=True, type=pathlib.Path)
    args = parser.parse_args()
    root = args.scratch.resolve()
    assert pristine.SCRATCH_ROOT in root.parents and root.name.startswith('b003-rust-')
    e = derivative.EVIDENCE
    receipt = json.loads((e / 'receipt.json').read_text())
    assert receipt['runtime_status'] != 'NOT_RUN', 'driver has not completed'
    source = pathlib.Path(receipt['derivative'])
    original_source = root / ('codex-' + pristine.COMMIT)
    pristine.verify_hash(root / 'source.tar.gz', pristine.ARCHIVE_SHA256)
    original_files = 0
    symlinks = 0
    derivative_changes = []
    with tarfile.open(root / 'source.tar.gz', 'r:gz') as archive:
        for member in archive:
            rel = pathlib.Path(member.name).relative_to('codex-' + pristine.COMMIT)
            if member.isfile():
                content = archive.extractfile(member)
                assert content is not None
                expected = hashlib.sha256(content.read()).hexdigest()
                pristine.verify_hash(original_source / rel, expected)
                original_files += 1
                if pristine.digest(source / rel) != expected:
                    derivative_changes.append(str(rel))
            elif member.issym():
                assert (original_source / rel).is_symlink() and (source / rel).is_symlink()
                assert (original_source / rel).readlink() == pathlib.Path(member.linkname)
                assert (source / rel).readlink() == pathlib.Path(member.linkname)
                symlinks += 1
    assert derivative_changes == ['codex-rs/Cargo.lock']
    before = (e / 'Cargo.lock.pristine').read_text()
    after = (e / 'Cargo.lock.normalized').read_text()
    versions = {p['name']: '0.173.0' for p in derivative.tomllib.loads(before)['package'] if 'source' not in p}
    graph = derivative.verify_graph(before, after, versions)
    assert graph == receipt['graph']
    assert derivative.normalize_lock(before, versions) == after
    pristine.verify_hash(source / 'codex-rs/Cargo.lock', receipt['lock_normalized_sha256'])
    for step in receipt['steps']:
        pristine.verify_hash(step['log'], step['log_sha256'])
        if 'cargo' in pathlib.Path(step['argv'][0]).name:
            assert '--locked' in step['argv']
    # Only public acquisition output and synthetic fixture results are expected.
    # Pattern scan is supplemental, not a proof that arbitrary text is secret-free.
    suspicious = []
    patterns = [r'sk-[A-Za-z0-9_-]{20,}', r'Bearer [A-Za-z0-9._-]{20,}',
                r'gh[pousr]_[A-Za-z0-9]{20,}', r'-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----']
    for path in e.rglob('*.log'):
        text = path.read_text(errors='replace')
        if any(re.search(p, text) for p in patterns):
            suspicious.append(str(path.relative_to(e)))
    assert not suspicious, 'potential secret pattern; do not archive without review'
    artifacts = {}
    for rel in ('target/debug/libcodex_core.rlib', 'target/debug/examples/b003_vardo'):
        path = root / rel
        if path.is_file():
            artifacts[rel] = {'sha256': pristine.digest(path), 'bytes': path.stat().st_size}
    product = (e / 'product-tests.log').read_text(errors='replace')
    counts = {}
    for key in ('tests', 'pass', 'fail', 'cancelled', 'skipped'):
        match = re.search(r'ℹ ' + key + r' (\d+)', product)
        assert match is not None, 'incomplete product test summary: ' + key
        counts[key] = int(match.group(1))
    result = {'status': 'VERIFIED_DERIVATIVE_EVIDENCE', 'runtime_status': receipt['runtime_status'],
              'commit': pristine.COMMIT, 'pristine_regular_files_unchanged': original_files,
              'pristine_and_derivative_symlinks_unchanged': symlinks,
              'derivative_changed_original_files': derivative_changes, 'graph': graph,
              'artifacts': artifacts, 'product_suite': counts,
              'credential_pattern_findings': suspicious,
              'scripts_sha256': {name: pristine.digest(derivative.HERE / name)
                                 for name in ('run.py', 'identity_derivative.py', 'host.rs',
                                              'runtime.sb', 'test_identity.py', 'verify_identity.py')},
              'archive_files_sha256': {str(p.relative_to(e)): pristine.digest(p)
                                      for p in e.rglob('*')
                                      if p.is_file() and p != e / 'final-verification.json'},
              'B003': 'OPEN', 'subscription_gate': 'OPEN', 'product_gate': 'OPEN'}
    (e / 'final-verification.json').write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps({k: v for k, v in result.items() if k != 'archive_files_sha256'}, indent=2))

if __name__ == '__main__':
    main()
