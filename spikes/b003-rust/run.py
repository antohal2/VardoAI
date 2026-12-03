#!/usr/bin/env python3
"""Pinned, scratch-only Codex embedding experiment. No installed CLI is executed.

Network is required for public source/toolchain/dependency acquisition, not inference.
The Rust runtime is launched only through a restrictive macOS sandbox profile.
"""
import argparse
import hashlib
import json
import os
import pathlib
import signal
import subprocess
import tarfile
import tempfile
import time

TAG = 'rust-v0.173.0'
TAG_OBJECT = '1920a2494b8717bb64337a9b49a3fac4af586109'
COMMIT = 'fcff6f6317b59220fa4a928b10c8f75cc706960d'
ARCHIVE_SHA256 = '3547775bd9c766d6526bcfb506248b1deadbbde79dc456028825e77c75f80f52'
TOOLCHAIN = '1.99.1'
HERE = pathlib.Path(__file__).resolve().parent
SCRATCH_ROOT = pathlib.Path('/Users/apetrenko/.hermes/cache/scratch')


def clean_env(root):
    root = pathlib.Path(root)
    return {
        'HOME': str(root / 'home'), 'CODEX_HOME': str(root / 'home' / '.codex'),
        'CARGO_HOME': str(root / 'cargo'), 'RUSTUP_HOME': str(root / 'rustup'),
        'TMPDIR': str(root / 'tmp'), 'PATH': str(root / 'cargo' / 'bin') + ':/usr/bin:/bin:/usr/sbin:/sbin',
        'LANG': 'en_US.UTF-8', 'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': '/dev/null',
        'GIT_TERMINAL_PROMPT': '0', 'CARGO_TARGET_DIR': str(root / 'target'),
        'CARGO_BUILD_JOBS': '4', 'CARGO_PROFILE_DEV_DEBUG': '0',
        'RUSTUP_TOOLCHAIN': TOOLCHAIN, 'CARGO_NET_RETRY': '1',
        # Public git CLI transport avoids this Mac's libgit2 SecureTransport closure.
        # This changes transport, never URLs, revisions, checksums, or dependencies.
        'CARGO_NET_GIT_FETCH_WITH_CLI': 'true',
        'CARGO_HTTP_TIMEOUT': '60', 'B003_SCRATCH': str(root),
    }


def digest(path):
    return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()


def verify_hash(path, expected):
    actual = digest(path)
    if actual != expected:
        raise ValueError(f'pinned bytes mismatch: {path}: {actual} != {expected}')
    return actual


def run_command(argv, cwd, env, log, timeout):
    started = time.monotonic()
    with open(log, 'wb') as output:
        process = subprocess.Popen(argv, cwd=cwd, env=env, stdout=output,
                                   stderr=subprocess.STDOUT, start_new_session=True)
        status = 'EXITED'
        try:
            rc = process.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            status = 'TIMEOUT'
            os.killpg(process.pid, signal.SIGTERM)
            try:
                rc = process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                rc = process.wait()
    return {'argv': argv, 'status': status, 'returncode': rc,
            'seconds': round(time.monotonic() - started, 3), 'log': str(log),
            'log_sha256': digest(log)}


def download(url, output, root, env):
    result = run_command(['/usr/bin/curl', '--fail', '--location', '--silent', '--show-error',
                          '--connect-timeout', '20', '--max-time', '180', url, '-o', str(output)],
                         root, env, root / (output.name + '.download.log'), 190)
    if result['returncode'] != 0:
        raise RuntimeError(result)


def source_manifest(source):
    return {str(p.relative_to(source)): digest(p) for p in sorted(source.rglob('*')) if p.is_file()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scratch', type=pathlib.Path, help='reuse this experiment scratch dir only')
    parser.add_argument('--install-rust', action='store_true', help='install pinned Rust only inside scratch')
    parser.add_argument('--timeout', type=int, default=900, help='per-build wall-clock limit, seconds')
    parser.add_argument('--prepare-only', action='store_true')
    args = parser.parse_args()
    root = (args.scratch or pathlib.Path(tempfile.mkdtemp(prefix='b003-rust-', dir=SCRATCH_ROOT))).resolve()
    if SCRATCH_ROOT not in root.parents or not root.name.startswith('b003-rust-'):
        parser.error('scratch must be a b003-rust-* directory under the configured scratch root')
    root.mkdir(exist_ok=True)
    env = clean_env(root)
    for name in ('home', 'tmp', 'evidence'):
        (root / name).mkdir(exist_ok=True)
    receipt = {'tag': TAG, 'tag_object': TAG_OBJECT, 'commit': COMMIT, 'scratch': str(root),
               'runtime_status': 'NOT_RUN', 'steps': []}
    evidence = root / 'evidence'

    def step(argv, name, cwd=root, timeout=args.timeout):
        result = run_command(argv, cwd, env, evidence / name, timeout)
        receipt['steps'].append(result)
        (evidence / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
        return result['returncode'] == 0 and result['status'] == 'EXITED'

    # Verify both the named tag and its peeled object from the public remote.
    if not step(['/usr/bin/git', 'ls-remote', 'https://github.com/openai/codex.git',
                 f'refs/tags/{TAG}', f'refs/tags/{TAG}^{{}}'], 'tag.log', timeout=60):
        return 2
    refs = (evidence / 'tag.log').read_text()
    if f'{TAG_OBJECT}\trefs/tags/{TAG}\n' not in refs or f'{COMMIT}\trefs/tags/{TAG}^{{}}\n' not in refs:
        raise ValueError('official tag changed; refuse source substitution')
    archive = root / 'source.tar.gz'
    if not archive.exists():
        download(f'https://codeload.github.com/openai/codex/tar.gz/{COMMIT}', archive, root, env)
    receipt['archive_sha256'] = verify_hash(archive, ARCHIVE_SHA256)
    source = root / f'codex-{COMMIT}'
    if not source.exists():
        with tarfile.open(archive, 'r:gz') as package:
            # Official archive, fixed hash. Reject path traversal and links escaping the root.
            for member in package.getmembers():
                target = (root / member.name).resolve()
                if root not in target.parents:
                    raise ValueError('archive path escapes scratch')
            package.extractall(root)
    # Compare every original regular source file with the verified archive before compiling.
    with tarfile.open(archive, 'r:gz') as package:
        for member in package.getmembers():
            if member.isfile():
                original = package.extractfile(member)
                assert original is not None
                expected = hashlib.sha256(original.read()).hexdigest()
                verify_hash(root / member.name, expected)
    workspace = source / 'codex-rs'
    lock = workspace / 'Cargo.lock'
    receipt['cargo_lock_sha256_before'] = digest(lock)
    receipt['source_manifest'] = source_manifest(source)
    (evidence / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    if args.prepare_only:
        print(json.dumps({'scratch': str(root), 'status': 'PREPARED', 'receipt': str(evidence / 'receipt.json')}))
        return 0
    if not (root / 'cargo/bin/cargo').exists():
        if not args.install_rust:
            raise RuntimeError('No scratch Rust. Rerun with --install-rust; installed CLI/toolchains are not used.')
        installer = root / 'rustup-init.sh'
        download('https://sh.rustup.rs', installer, root, env)
        if not step(['/bin/sh', str(installer), '-y', '--no-modify-path', '--profile', 'minimal',
                     '--default-toolchain', TOOLCHAIN], 'rust-install.log', timeout=300):
            return 2
    cargo = str(root / 'cargo/bin/cargo')
    step([str(root / 'cargo/bin/rustc'), '--version', '--verbose'], 'rust-version.log')
    # Check unmodified upstream first; dependencies and lockfile are never replaced.
    baseline = step([cargo, 'check', '--locked', '-p', 'codex-core', '--lib'], 'baseline-build.log', workspace)
    receipt['cargo_lock_sha256_after'] = verify_hash(lock, receipt['cargo_lock_sha256_before'])
    if not baseline:
        receipt['runtime_status'] = 'BLOCKED_BASELINE_BUILD'
    else:
        examples = workspace / 'core/examples'
        examples.mkdir(exist_ok=True)
        target = examples / 'b003_vardo.rs'
        if target.exists() and digest(target) != digest(HERE / 'host.rs'):
            raise ValueError('refuse to overwrite a different example')
        target.write_bytes((HERE / 'host.rs').read_bytes())
        built = step([cargo, 'build', '--locked', '-p', 'codex-core', '--example', 'b003_vardo'],
                     'host-build.log', workspace)
        if built:
            # The profile is mandatory: no external network, child exec, Keychain/Mach lookup,
            # or reads outside scratch/system runtimes. Build network is intentionally separate.
            profile = (HERE / 'runtime.sb').read_text().replace('@SCRATCH@', str(root))
            (evidence / 'runtime.sb').write_text(profile)
            ran = step(['/usr/bin/sandbox-exec', '-f', str(evidence / 'runtime.sb'),
                        str(root / 'target/debug/examples/b003_vardo')], 'runtime.log', root / 'home', 120)
            runtime_log = (evidence / 'runtime.log').read_text(errors='replace')
            marker = any(line.strip().startswith('{') and
                         json.loads(line).get('result') == 'PASS_SYNTHETIC_PROBES'
                         for line in runtime_log.splitlines() if line.strip().startswith('{'))
            receipt['runtime_status'] = ('PASS_SYNTHETIC_PROBES' if ran and marker
                                         else 'FAILED_OR_BLOCKED_RUNTIME')
        else:
            receipt['runtime_status'] = 'BLOCKED_HOST_BUILD'
    receipt['cargo_lock_sha256_after'] = verify_hash(lock, receipt['cargo_lock_sha256_before'])
    for relative, expected in receipt['source_manifest'].items():
        verify_hash(source / relative, expected)
    receipt['original_source_files_unchanged'] = len(receipt['source_manifest'])
    receipt['driver_sha256'] = digest(HERE / 'run.py')
    receipt['host_sha256'] = digest(HERE / 'host.rs')
    (evidence / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print(json.dumps({'scratch': str(root), 'status': receipt['runtime_status'],
                      'receipt': str(evidence / 'receipt.json')}))
    return 0 if receipt['runtime_status'] == 'PASS_SYNTHETIC_PROBES' else 2


if __name__ == '__main__':
    raise SystemExit(main())
