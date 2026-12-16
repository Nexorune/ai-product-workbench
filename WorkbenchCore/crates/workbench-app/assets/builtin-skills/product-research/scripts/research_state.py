#!/usr/bin/env python3
"""Shared research store. Records actual research, never performs or invents it."""
import argparse
import contextlib
import datetime
import errno
import json
import os
from pathlib import Path
import tempfile
import uuid

KINDS = {'source', 'website', 'app', 'report'}
STATUSES = {'pending', 'analyzing', 'partial', 'completed', 'failed'}
CONFIDENCES = {'observed', 'inferred', 'unknown'}
SELECTIONS = {'none', 'candidate', 'adopted', 'deferred', 'rejected'}
LIMIT = 8_000_000


def safe_id(value):
    return isinstance(value, str) and 0 < len(value) <= 80 and all(c.isascii() and (c.isalnum() or c in '-_') for c in value)


def text(value, limit, required=False):
    if not isinstance(value, str) or len(value.encode('utf-8')) > limit or '\0' in value or (required and not value.strip()):
        raise ValueError('Invalid or oversized research text')


def validate(r):
    allowed = {'id', 'kind', 'name', 'target', 'question', 'status', 'summary', 'report_path', 'findings', 'created_at', 'updated_at'}
    if not isinstance(r, dict) or set(r) - allowed:
        raise ValueError('Invalid research reference fields')
    if r.get('kind') not in KINDS:
        raise ValueError('Invalid research kind')
    if r.get('status') not in STATUSES:
        raise ValueError('Invalid research status')
    if not isinstance(r.get('id', ''), str) or (r.get('id') and not safe_id(r['id'])):
        raise ValueError('Invalid research id')
    for key, limit, required in [('name', 300, True), ('target', 4096, True), ('question', 20000, False), ('summary', 50000, False)]:
        text(r.get(key), limit, required)
    if r['kind'] == 'website' and not r['target'].startswith(('http://', 'https://')):
        raise ValueError('Website reference requires an HTTP URL')
    if r.get('report_path') is not None and (not r.get('id') or r['report_path'] != f"research/reports/{r['id']}.md"):
        raise ValueError('Invalid research report path')
    findings = r.get('findings')
    if not isinstance(findings, list) or len(findings) > 100:
        raise ValueError('Too many research findings')
    ids = set()
    for f in findings:
        if not isinstance(f, dict) or set(f) != {'id', 'title', 'detail', 'confidence', 'evidence', 'selection'}:
            raise ValueError('Invalid finding fields')
        if not safe_id(f['id']) or f['id'] in ids:
            raise ValueError('Invalid or duplicate finding id')
        ids.add(f['id'])
        text(f['title'], 500, True)
        text(f['detail'], 20000)
        if f['confidence'] not in CONFIDENCES:
            raise ValueError('Invalid finding confidence')
        if f['selection'] not in SELECTIONS:
            raise ValueError('Invalid finding selection')
        if not isinstance(f['evidence'], list) or len(f['evidence']) > 30:
            raise ValueError('Too many evidence references')
        for e in f['evidence']:
            text(e, 4096, True)
        if f['confidence'] == 'observed' and not f['evidence']:
            raise ValueError('Observed findings require evidence')


def directory(workspace):
    if not str(workspace).strip():
        raise ValueError('Choose a project directory')
    root = Path(workspace).resolve(strict=True)
    if not root.is_dir():
        raise ValueError('Workspace must be a directory')
    directory = root / 'research'
    for p in [directory, directory / 'references.json', directory / '.references-lock']:
        if p.is_symlink():
            raise ValueError('Research store must not be a symlink')
    return directory


def read(directory):
    path = directory / 'references.json'
    if not path.exists():
        return {'references': []}
    if not path.is_file() or path.stat().st_size > LIMIT:
        raise ValueError('Invalid or oversized research store')
    state = json.loads(path.read_text())
    if not isinstance(state, dict) or not isinstance(state.get('references'), list) or len(state['references']) > 200:
        raise ValueError('Invalid research store JSON')
    ids = set()
    for r in state['references']:
        validate(r)
        if not safe_id(r.get('id')) or r['id'] in ids:
            raise ValueError('Invalid or duplicate research id')
        ids.add(r['id'])
    return state


def atomic_write(path, data):
    if path.is_symlink():
        raise ValueError('Research store must not be a symlink')
    fd, temp = tempfile.mkstemp(prefix='.research-', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
        os.replace(temp, path)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)


@contextlib.contextmanager
def lock(directory):
    path = directory / '.references-lock'
    if path.is_symlink():
        raise ValueError('Research store must not be a symlink')
    if path.is_dir():
        raise ValueError('Legacy research lock directory exists; stop all old writers and verify it is unused before removing it')
    if path.exists() and not path.is_file():
        raise ValueError('Research lock must be a regular file')
    # Keep this file: unlinking a locked inode would allow a second writer.
    # Closing the handle (including process termination) releases the OS lock.
    with path.open('a+b') as file:
        try:
            if os.name == 'nt':
                import msvcrt
                file.seek(0)
                msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            if error.errno in (errno.EACCES, errno.EAGAIN):
                raise ValueError('Research is being updated; retry shortly') from None
            raise
        yield


def render(r):
    lines = [f"# {r['name']}", '', f"- Reference ID: {r['id']}", f"- Kind: {r['kind']}", f"- Target: {r['target']}", f"- Status: {r['status']}", f"- Updated: {r['updated_at']}", '', '## Research question / scope', r['question'], '', '## Summary / limitations', r['summary'], '', '## Findings']
    for f in r['findings']:
        lines += ['', f"### {f['id']}: {f['title']}", f"Confidence: {f['confidence']} | Selection at report generation: {f['selection']}", '', f['detail'], '', 'Evidence:']
        lines += [f'- {e}' for e in f['evidence']] or ['- Not available; see confidence and limitations.']
    lines += ['', '## Planning handoff', 'Current selections are in research/references.json; this report records the analysis snapshot. Selections do not confirm a PRD or authorize development.', '']
    return '\n'.join(lines).encode('utf-8')


def save(workspace, reference):
    validate(reference)
    d = directory(workspace)
    d.mkdir(exist_ok=True)
    with lock(d):
        state = read(d)
        r = dict(reference)
        now = datetime.datetime.now(datetime.timezone.utc).isoformat()
        old = next((x for x in state['references'] if x['id'] == r.get('id')), None)
        if r.get('id') and old is None:
            raise ValueError('Research reference not found')
        if r['status'] == 'completed' and (old is None or old['status'] != 'completed'):
            raise ValueError("Only the user marks research completed, by closing it out in the research panel; save 'partial' instead")
        if old:
            r['created_at'] = old.get('created_at')
            # A repeated analysis cannot overwrite user decisions. Retain selected old findings too.
            selections = {f['id']: f for f in old['findings']}
            for f in r['findings']:
                if f['id'] in selections:
                    f['selection'] = selections.pop(f['id'])['selection']
            r['findings'] += [f for f in selections.values() if f['selection'] != 'none']
        else:
            if len(state['references']) >= 200:
                raise ValueError('Too many research references')
            r['id'] = 'ref-' + uuid.uuid4().hex
            r['created_at'] = now
        r['updated_at'] = now
        r['report_path'] = f"research/reports/{r['id']}.md"
        validate(r)
        reports = d / 'reports'
        if reports.is_symlink():
            raise ValueError('Research reports must not be a symlink')
        reports.mkdir(exist_ok=True)
        if old:
            state['references'][state['references'].index(old)] = r
        else:
            state['references'].append(r)
        encoded = json.dumps(state, ensure_ascii=False, indent=2).encode('utf-8')
        if len(encoded) > LIMIT:
            raise ValueError('Research store exceeds size limit')
        atomic_write(reports / (r['id'] + '.md'), render(r))
        atomic_write(d / 'references.json', encoded)
        return state


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--workspace', required=True)
    p.add_argument('command', choices=['status', 'save'])
    p.add_argument('--input', help='JSON file containing one reference; id empty for create')
    args = p.parse_args()
    try:
        if args.command == 'status':
            result = read(directory(args.workspace))
        else:
            if not args.input:
                p.error('save requires --input')
            path = Path(args.input)
            if path.stat().st_size > LIMIT:
                raise ValueError('Oversized research input')
            result = save(args.workspace, json.loads(path.read_text()))
        print(json.dumps(result, ensure_ascii=False))
    except (ValueError, OSError, KeyError, TypeError) as error:
        p.exit(1, f'{error}\n')


if __name__ == '__main__':
    main()
