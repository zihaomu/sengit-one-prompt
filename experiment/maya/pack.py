"""Prepare a dedicated Maya pack. The default is a download-free size check."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
META = json.loads((HERE / 'weights.json').read_text())


def verified(path, spec):
    if path.stat().st_size != spec['size']:
        return False
    if 'sha256' in spec:
        with path.open('rb') as f:
            return hashlib.file_digest(f, 'sha256').hexdigest() == spec['sha256']
    payload = path.read_bytes()
    blob = b'blob %d\0' % len(payload) + payload
    return hashlib.sha1(blob).hexdigest() == spec['gitBlob']


def prepare(work):
    from huggingface_hub import hf_hub_download
    maya, raw, pack = (work / name for name in ('maya', 'raw', 'run'))
    if not (maya / 'build-hip/maya-ds4').is_file():
        raise SystemExit('Run build.sh before downloading weights.')
    if pack.exists():
        raise SystemExit('run/ already exists. Verify it or move it aside before re-packing.')
    raw.mkdir(exist_ok=True)
    files = []
    for source in META.values():
        for name, spec in source['files'].items():
            if Path(name).name != name or name in files:
                raise ValueError(name)
            print('Fetching and verifying', name, flush=True)
            path = Path(hf_hub_download(repo_id=source['repo'], revision=source['rev'],
                                        filename=name, local_dir=raw))
            if not verified(path, spec):
                raise SystemExit(f'Checksum mismatch for {name}. Do not use this file.')
            files.append(name)
    pack.mkdir()
    for name in files:
        src, dest = raw / name, pack / name
        # Only the MTP tensor file will be rewritten by the upstream reorder tool.
        if name.endswith('.safetensors') and name != 'head-mtp.safetensors':
            os.link(src, dest)
        else:
            shutil.copyfile(src, dest)
    logs = work / 'manifests'
    logs.mkdir(exist_ok=True)
    os.environ['OPENBLAS_NUM_THREADS'] = '1'

    def run(*cmd):
        subprocess.run([sys.executable, *cmd], check=True, cwd=maya)

    run('tools/ds4/reorder.py', pack / 'head-mtp.safetensors', '--manifests', logs)
    run('tools/ds4/pack.py', '--model', pack)
    run('-c', """import maya,sys
cfg={'args':['--pack',sys.argv[1]]}
if not maya.CDS.has_drafter(cfg): raise SystemExit('No DSpark tensors')
maya.ds4_seed_profile(cfg)""", pack / 'maya-ds4')
    print('Pack ready in', pack)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--download', action='store_true', help='fetch ~344 GiB and build the pack')
    args = cli.parse_args()
    count = 0
    for source in META.values():
        size = sum(f['size'] for f in source['files'].values())
        count += sum(n.endswith('.safetensors') for n in source['files'])
        print(source['repo'], source['rev'], f'{size/2**30:.2f} GiB')
    if count != 44:
        raise SystemExit('Expected 42 EXL3 and two Engram shards.')
    if args.download:
        prepare(Path(os.environ['WORK']).resolve())
