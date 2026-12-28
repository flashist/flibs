import { cpSync, lstatSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

// Run from a consumer after npm ci. Keep third-party dependencies (especially
// Pixi and GSAP) in the consumer's locked tree and never follow a package link.
const manifest = path => JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
const {dependencies} = manifest('.');
const scope = 'node_modules/@flashist';
for (const path of ['node_modules', scope]) {
    if (!lstatSync(path).isDirectory()) throw new Error('Expected a local directory at ' + path);
}
const packages = ['fcore', 'flibs', 'fconsole'].filter(name => dependencies['@flashist/' + name]);
for (const name of packages) {
    const from = join('..', name, 'dist');
    const to = join(scope, name);
    const expected = '@flashist/' + name;
    const local = manifest(from);
    if (!lstatSync(to).isDirectory() || manifest(to).name !== expected || local.name !== expected) {
        throw new Error('Check the installed package and sibling build for ' + expected);
    }
    const work = mkdtempSync(join(scope, '.local-'));
    const previous = join(work, 'previous');
    const next = join(work, 'next');
    cpSync(from, next, {recursive:true});
    renameSync(to, previous);
    try {
        renameSync(next, to);
    } catch (error) {
        renameSync(previous, to);
        throw error;
    }
    rmSync(work, {recursive:true});
    console.log('Using local', expected, local.version, '(manifest requests', dependencies[expected] + ')');
}
