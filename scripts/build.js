'use strict';

const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function bundle() {
  let page = read('web/index.html');
  const embed = (tag, file, replacement) => {
    if (!page.includes(tag)) throw new Error('Missing asset tag for ' + file);
    page = page.replace(tag, () => replacement(read(file)));
  };
  embed('<link rel="stylesheet" href="style.css">', 'web/style.css',
    css => '<style>\n' + css + '\n</style>');
  for (const source of ['../src/timing.js', 'app.js']) {
    embed('<script src="' + source + '"></script>', 'web/' + source,
      js => '<script>\n' + js.replace(/<\/script/gi, '<\\/script') + '\n</script>');
  }
  return page;
}

if (require.main === module) {
  const folder = path.join(root, 'dist');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'subtitle-timing-check.html'), bundle());
  console.log('Built dist/subtitle-timing-check.html');
}
module.exports = bundle;
