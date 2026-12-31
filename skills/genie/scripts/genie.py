"""Genie preview and queue CLI. The target project owns all state."""
import argparse
import json
from pathlib import Path
import sys
import time

if sys.version_info < (3, 10) or sys.platform not in ('darwin', 'linux'):
    sys.exit('Genie needs Python 3.10+ on macOS or Linux (POSIX file locking).')

sys.path.insert(0, str(Path(__file__).resolve().parent / 'runtime'))
from notes import STATES, append, log_path, pending, queue
from server import preview


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path.cwd(), help='target checkout (default cwd)')
    parser.add_argument('--project', required=True, help='lowercase project slug')
    commands = parser.add_subparsers(dest='command', required=True)
    serve = commands.add_parser('preview', help='serve a public build on loopback')
    serve.add_argument('--build', help='directory inside root, default dist/<project>')
    serve.add_argument('--adapter', help='trusted preview-only .js file inside root')
    serve.add_argument('--port', type=int, default=8765, help='use 0 for an available port')
    listing = commands.add_parser('queue', help='pending notes in priority order as JSON')
    listing.add_argument('--all', action='store_true', help='also include done and archived notes')
    commands.add_parser('watch', help='print each changed pending snapshot until Ctrl+C')
    status = commands.add_parser('status', help='update one pending note')
    status.add_argument('id')
    status.add_argument('state', choices=STATES)
    status.add_argument('message', help='short progress update, question or test result')
    args = parser.parse_args()
    root = args.root.resolve(strict=True)
    if not root.is_dir():
        parser.error('The target must be a directory')
    path = log_path(args.project, root)
    if args.command == 'preview':
        if not 0 <= args.port <= 65535:
            parser.error('Port must be between 0 and 65535')
        with preview(args.project, args.port, root, build=args.build, adapter=args.adapter) as server:
            print(f'http://{server.authority}/{args.project}/', flush=True)
            server.serve_forever()
    elif args.command == 'watch':
        last = None
        while True:
            current = pending(path)
            if current != last:
                print(json.dumps(list(current.values())), flush=True)
                last = current
            time.sleep(1)
    elif args.command == 'queue':
        rows = queue(path) if args.all else pending(path)
        print(json.dumps(list(rows.values())))
    else:
        if not args.message.strip() or len(args.message) > 500:
            parser.error('Supply 1–500 characters of status text')
        append(path, dict(type=args.state, id=args.id, message=args.message.strip()))
        print(args.id, args.state)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError) as error:
        sys.exit(str(error))
    except KeyboardInterrupt:
        pass
