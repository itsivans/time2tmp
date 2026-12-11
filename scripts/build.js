const fs = require('node:fs');
const path = require('node:path');
const files = require('./public-files.js');
const root = path.resolve(__dirname, '..');
const output = path.resolve(root, 'dist');
if (path.dirname(output) !== root || path.basename(output) !== 'dist') throw new Error('Invalid build output');
if (fs.existsSync(output)) {
  if (fs.lstatSync(output).isSymbolicLink() || fs.realpathSync(output) !== output) throw new Error('Refusing to clean redirected build output');
  fs.rmSync(output, {recursive: true});
}
for (const file of files) {
  const source = path.resolve(root, file);
  const target = path.resolve(output, file);
  if (!source.startsWith(root + path.sep) || !target.startsWith(output + path.sep) || fs.lstatSync(source).isSymbolicLink()) throw new Error('Invalid public path');
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.copyFileSync(source, target);
}
console.log(`Built ${files.length} public files in dist/. Archives, mockups and development files excluded.`);
