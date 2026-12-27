// Bundle the same scripts and styles for double-click use without a server.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Script } from 'node:vm';
const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const html = read('index.html')
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, file) => `<style>\n${read(file)}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, file) => {
    const source = read(file);
    new Script(source, { filename: file });
    return `<script>\n/* ${file} */\n${source.replace(/<\/script/gi,'<\\/script')}\n</script>`;
  });
mkdirSync(new URL('dist/', root), {recursive:true});
writeFileSync(new URL('dist/Trade-Journal.html', root), html);
console.log('Created dist/Trade-Journal.html');
