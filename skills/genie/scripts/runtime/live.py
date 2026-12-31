"""Version the preview without altering the host's build or application state."""
from hashlib import sha256


def inject(html, name, overlay, adapter):
    digest = sha256(html)
    digest.update(sha256(overlay).digest())
    scripts = b''
    if adapter is not None:
        digest.update(sha256(adapter).digest())
        scripts = b'<script src="/_feedback/adapter.js"></script>'
    version = digest.hexdigest()[:20]
    enabled = ' data-adapter="1"' if adapter is not None else ''
    scripts += (f'<script src="/_feedback/overlay.js" data-project="{name}" '
                f'data-version="{version}"{enabled}></script>').encode()
    end = html.lower().rfind(b'</body>')
    if end < 0:
        end = len(html)
    return html[:end] + scripts + html[end:], version
