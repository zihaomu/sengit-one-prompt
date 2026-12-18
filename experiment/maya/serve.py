"""Emit the two-card runtime configuration, or start an authenticated loopback server."""
import argparse
import getpass
import json
import os
from pathlib import Path
import sys

MODEL = 'deepseek-v4.1-flash-1214'
PORT = 8152
TUNING = dict(
    ROCBLAS_USE_HIPBLASLT='0', MAYA_DS4_TP_ERROR='1', MAYA_DS4_SLOT_KEEP='0',
    DS4_ATTN_SLAB_MB='64', DS4_ATTN_WMMA='1', DS4_CHUNK_MIN='128', DS4_DECODE_TRIM='12',
    DS4_HC_FUSE='2', DS4_INDEX_TC='1', DS4_LANE_SPIN_US='200', DS4_ROUTE_FUSE='2',
    DS4_W16_MB='128', DS4_WARM_CAP_GB='6', DS4_AR2='2', DS4_AR2_DECODE='1', DS4_EXL3_LEND='0',
    DS4_TP_CHECK='1', DS4_YOCO_TP='1', MAYA_DS4_RESTORE_TAIL='0', DS4_DRAFT_DEV='1,0,0',
    DS4_DRAFT_VRAM='96,48,32', DS4_DSPARK_SAMPLE='1', MAYA_DS4_DSPARK_CUM='0.35',
    JAY_CACHE_PCT='70', JAY_PREFETCH='1',
)


def config(work, pair):
    maya = work / 'maya'
    pack = work / 'run/maya-ds4'
    return dict(
        exe=str(maya / 'build-hip/maya-ds4'), cwd=str(maya),
        args=['--pack', str(pack), '--max-context', '1048576', '--tp', '2', '--dspark', 'on',
              '--vision', 'off', '--reserve-mib', '1536', '--mmap-experts', 'off',
              '--cpu-threads', '16', '--prefill-chunk', '8192'],
        tokenizer=str(pack / 'tokenizer'), model_name=MODEL, backend='hip', gpu=pair,
        lib_dirs=['/opt/rocm/lib'], env=TUNING, sampling=dict(temperature=1.0, top_p=1.0),
        reasoning_effort='high', host='127.0.0.1', port=PORT,
        log=str(work / 'engine.log'), installer=dict(family='deepseek', ds4_quant='exl3-2.25'))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--gpus', default='0,1', help='two idle GPUs on the same NUMA node')
    cli.add_argument('--numa', type=int, help='NUMA node for both cards')
    cli.add_argument('--start', action='store_true', help='otherwise print JSON only')
    args = cli.parse_args()
    pair = [int(x) for x in args.gpus.split(',')]
    if len(pair) != 2 or min(pair) < 0 or pair[0] >= pair[1]:
        cli.error('Choose two distinct GPU IDs in ascending order.')
    work = Path(os.environ.get('WORK', './work')).resolve()
    cfg = config(work, pair)
    if not args.start:
        print(json.dumps(cfg, indent=2))
        sys.exit()
    if not os.environ.get('WORK') or args.numa is None or args.numa < 0:
        cli.error('Set WORK and specify --numa before launch.')
    if not Path(cfg['exe']).is_file() or not (work / 'run/maya-ds4/engram.bin').is_file():
        cli.error('Build the engine and finish the pack first.')
    available = next(int(line.split()[1]) for line in Path('/proc/meminfo').read_text().splitlines()
                     if line.startswith('MemAvailable:'))
    if available < 210 * 1024**2:
        cli.error('This cache profile expects 210 GiB available before startup.')
    key = getpass.getpass('New local Maya key (also enter this in DSH): ').strip()
    if len(key) < 24 or ',' in key or not key.isascii() or any(c.isspace() for c in key):
        cli.error('Use a long random local key without commas or whitespace.')
    os.umask(0o077)
    os.chdir(cfg['cwd'])
    target = work / 'serve.json'
    target.write_text(json.dumps(cfg, indent=2))
    env = dict(os.environ, MAYA_API_KEY=key, HIP_VISIBLE_DEVICES=args.gpus)
    env['LD_LIBRARY_PATH'] = '/opt/rocm/lib:' + env.get('LD_LIBRARY_PATH', '')
    node = str(args.numa)
    os.execvpe('numactl', ['numactl', '--cpunodebind='+node, '--preferred='+node,
               '.venv/bin/python', 'serve/server.py', '--engine', 'maya', '--config', str(target),
               '--host', cfg['host'], '--port', str(PORT)], env)
