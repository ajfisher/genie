"""Append-only local notes. Nothing in this directory is a build input."""
import fcntl
import json
import os
from pathlib import Path
import re
from datetime import datetime, timezone

STATES = ('queued', 'working', 'required', 'done')
FILING = {'archive': 'archived', 'restore': 'done'}


def log_path(name, root):
    if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', name):
        raise ValueError('Use a lowercase project slug such as my-app')
    path = root / '.local' / 'feedback' / (name + '.jsonl')
    check_path(path)
    return path


def check_path(path):
    if any(p.is_symlink() for p in (path.parent.parent, path.parent, path, path.with_suffix(''))):
        raise ValueError('Use a local feedback directory without symlinks')


def records(file):
    rows = []
    for number, line in enumerate(file, 1):
        if line.strip():
            try:
                row = json.loads(line)
                if not isinstance(row, dict) or not {'id', 'type', 'at'} <= row.keys():
                    raise ValueError()
                rows.append(row)
            except ValueError:
                raise ValueError(f'Invalid queue row {number}. Back up the log before repair.') from None
    return rows


def append(path, event, image=None):
    """Serialize submissions and CLI resolutions. A retried POST keeps its ID."""
    check_path(path)
    if event['type'] != 'note' and not path.exists():
        raise ValueError('Unknown note ID')
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Protect new notes even in a checkout without its own ignore rule.
    try:
        with (path.parent / '.gitignore').open('x', encoding='utf-8') as ignore:
            ignore.write('*\n')
    except FileExistsError:
        pass
    with path.open('a+', encoding='utf-8') as file:
        fcntl.flock(file, fcntl.LOCK_EX)
        file.seek(0)
        events = records(file)
        if event['type'] != 'note' and not events:
            raise ValueError('Select an open note from this project’s queue')
        history = [row for row in events if row['id'] == event['id']]
        if image is not None:
            key = event.get('submission', event['id'])
            if event['type'] not in ('note', 'followup') or not re.fullmatch('[a-f0-9]{12}', key):
                raise ValueError('Invalid attachment')
            event = dict(event, shot=key + '.jpg')
        if event['type'] == 'move':
            target = event.get('target')
            if (event['id'] == target or not isinstance(event.get('after'), bool)
                    or not any(r['id'] == target and r['type'] == 'note' for r in events)):
                raise ValueError('Invalid priority target')
        if event['type'] != 'note' and not history:
            raise ValueError('Unknown note ID')
        if event['type'] in (*FILING, *STATES, 'followup'):
            latest = next(row for row in reversed(history) if row['type'] != 'move')
            completed = latest['type'] == 'done' or latest['type'] in FILING
        if event['type'] in STATES and completed:
            raise ValueError('Only the tester can reopen a completed note')
        if event['type'] in FILING:
            if not completed:
                raise ValueError('Only completed notes can be archived or restored')
            if FILING.get(latest['type'], 'done') == FILING[event['type']]:
                return latest
        if event['type'] == 'followup':
            for row in history:
                if row.get('submission') == event['submission']:
                    if row['text'] != event['text'] or row.get('shot') != event.get('shot'):
                        raise ValueError('Follow-up already saved with different text')
                    return row
            if not completed:
                raise ValueError('Only completed notes can be reopened')
        if event['type'] not in ('note', 'move', 'followup', *FILING, *STATES):
            raise ValueError('Use queued, working, required or done')
        if event['type'] == 'required' and not event.get('message', '').strip():
            raise ValueError('Include a question in MESSAGE')
        for row in history if event['type'] == 'note' else history[-1:]:
            if event['type'] != 'move' and row['type'] == event['type'] and row.get('message', '') == event.get('message', ''):
                if event['type'] == 'note' and (row['text'] != event['text']
                                                or row.get('shot') != event.get('shot')):
                    raise ValueError('Note already saved with different text')
                return row
        row = dict(event, at=datetime.now(timezone.utc).isoformat(timespec='seconds'))
        if image is not None:
            directory = path.with_suffix('')
            directory.mkdir(mode=0o700, exist_ok=True)
            if directory.is_symlink():
                raise ValueError('Invalid attachment directory')
            target = directory / event['shot']
            if target.is_symlink():
                raise ValueError('Invalid attachment')
            if target.exists():
                if target.read_bytes() != image:
                    raise ValueError('Attachment ID already used')
            else:
                with target.open('xb') as capture:
                    capture.write(image)
                    capture.flush()
                    os.fsync(capture.fileno())
        file.seek(0, os.SEEK_END)
        # Imported JSONL can have a valid final record without a newline.
        if file.tell() and os.pread(file.fileno(), 1, file.tell() - 1) != b'\n':
            file.write('\n')
        file.write(json.dumps(row, ensure_ascii=False) + '\n')
        file.flush()
        os.fsync(file.fileno())
        return row


def queue(path):
    check_path(path)
    if not path.exists():
        return {}
    with path.open(encoding='utf-8') as file:
        fcntl.flock(file, fcntl.LOCK_SH)
        notes = {}
        order = []
        for row in records(file):
            if row['type'] == 'note':
                order.append(row['id'])
                notes[row['id']] = dict(row, status='queued', message='', updated=row['at'])
            elif row['type'] == 'followup':
                item = notes[row['id']]
                item['text'] += '\n\nFollow-up · ' + row['text']
                item.update(status='queued', updated=row['at'], message='Reopened',
                            context=row['context'], dictated=row['dictated'])
            elif row['type'] == 'move':
                order.remove(row['id'])
                order.insert(order.index(row['target']) + row['after'], row['id'])
            elif row['type'] in FILING:
                notes[row['id']].update(status=FILING[row['type']], updated=row['at'])
            else:
                notes[row['id']].update(status=row['type'], message=row.get('message', ''), updated=row['at'])
            if row.get('shot'):
                notes[row['id']].setdefault('shots', []).append(row['shot'])
        return {key: notes[key] for key in order}


def pending(path):
    items = [row for row in queue(path).values() if row['status'] not in ('done', 'archived')]
    return {row['id']: dict(row, priority=i) for i, row in enumerate(items, 1)}
