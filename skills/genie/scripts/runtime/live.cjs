'use strict';

const { createHash } = require('node:crypto');

// Keep the same revision across runtimes and preserve the app's original bytes.
function inject(html, project, overlay, adapter) {
  const digest = createHash('sha256').update(html);
  digest.update(createHash('sha256').update(overlay).digest());
  let scripts = '';
  if (adapter != null) {
    digest.update(createHash('sha256').update(adapter).digest());
    scripts = '<script src="/_feedback/adapter.js"></script>';
  }
  const version = digest.digest('hex').slice(0, 20);
  const enabled = adapter == null ? '' : ' data-adapter="1"';
  scripts += `<script src="/_feedback/overlay.js" data-project="${project}" data-version="${version}"${enabled}></script>`;

  // Latin-1 keeps string offsets aligned with bytes even for a UTF-8 page.
  const end = html.toString('latin1').toLowerCase().lastIndexOf('</body>');
  const offset = end < 0 ? html.length : end;
  return {
    html: Buffer.concat([html.subarray(0, offset), Buffer.from(scripts), html.subarray(offset)]),
    version,
  };
}

module.exports = { inject };
