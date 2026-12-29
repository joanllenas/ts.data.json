import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAIN_EXPORTS, MINI_EXPORTS } from '../expected-exports';

// Asserts the contract of the built artifacts, which is what consumers actually get.
// The suites under src/ cannot see a broken exports map or a missing file.

const require_ = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

type Pkg = {
  main?: string;
  module?: string;
  types?: string;
  exports: Record<string, Record<string, Record<string, string>>>;
};

const pkg: Pkg = JSON.parse(
  readFileSync(resolve(root, 'package.json'), 'utf8')
);

const declaredPaths = (node: unknown): string[] => {
  if (typeof node === 'string') {
    return [node];
  }
  if (node !== null && typeof node === 'object') {
    return Object.values(node).flatMap(declaredPaths);
  }
  return [];
};

const runtimeNames = (mod: object) =>
  Object.keys(mod)
    .filter(name => name !== 'default' && name !== '__esModule')
    .sort();

describe('published package contract', () => {
  it('every path package.json points at exists in the build', () => {
    const declared = [
      pkg.main,
      pkg.module,
      pkg.types,
      ...declaredPaths(pkg.exports)
    ].filter(
      (path): path is string =>
        typeof path === 'string' && path.startsWith('./')
    );
    expect(declared.length).toBeGreaterThan(0);
    expect(declared.filter(path => !existsSync(resolve(root, path)))).toEqual(
      []
    );
  });

  it('the built ESM entries export exactly the documented names', async () => {
    const main = await import(resolve(root, pkg.exports['.'].import.default));
    const mini = await import(
      resolve(root, pkg.exports['./mini'].import.default)
    );
    expect(runtimeNames(main)).toEqual([...MAIN_EXPORTS].sort());
    expect(runtimeNames(mini)).toEqual([...MINI_EXPORTS].sort());
  });

  it('the built CJS entries export exactly the documented names', () => {
    const main = require_(resolve(root, pkg.exports['.'].require.default));
    const mini = require_(resolve(root, pkg.exports['./mini'].require.default));
    expect(runtimeNames(main)).toEqual([...MAIN_EXPORTS].sort());
    expect(runtimeNames(mini)).toEqual([...MINI_EXPORTS].sort());
  });

  it('a decoder runs in each built artifact', async () => {
    const esm = await import(resolve(root, pkg.exports['.'].import.default));
    const cjs = require_(resolve(root, pkg.exports['.'].require.default));
    const esmMini = await import(
      resolve(root, pkg.exports['./mini'].import.default)
    );
    expect(esm.string().decode('x').ok).toBe(true);
    expect(cjs.string().decode('x').ok).toBe(true);
    expect(esmMini.decode(esmMini.string(), 'x').ok).toBe(true);
  });

  it('parse() throws the exported DecodingError in each built artifact', async () => {
    // The build is minified, so the class name is not reliable but `name` must be.
    const artifacts = [
      {
        main: await import(resolve(root, pkg.exports['.'].import.default)),
        mini: await import(resolve(root, pkg.exports['./mini'].import.default))
      },
      {
        main: require_(resolve(root, pkg.exports['.'].require.default)),
        mini: require_(resolve(root, pkg.exports['./mini'].require.default))
      }
    ];
    for (const { main, mini } of artifacts) {
      expect(mini.DecodingError).toBe(main.DecodingError);
      expect(() => main.string().parse(1)).toThrow(main.DecodingError);
      expect(new main.DecodingError([]).name).toBe('DecodingError');
    }
  });

  it('every source map contains its sources', () => {
    // The package does not contain `src/`, so a map without `sourcesContent` refers to a missing file.
    // TypeScript never adds `sourcesContent` to a declaration map, so `declarationMap` must stay off.
    const dist = resolve(root, 'dist');
    const maps = readdirSync(dist, {
      recursive: true,
      encoding: 'utf8'
    }).filter(path => path.endsWith('.map'));
    expect(maps.length).toBeGreaterThan(0);
    expect(
      maps.filter(path => {
        const map = JSON.parse(readFileSync(resolve(dist, path), 'utf8'));
        return map.sourcesContent?.length !== map.sources.length;
      })
    ).toEqual([]);
  });

  it('publishes no declaration with the internal tag', () => {
    // `check:consumer` detects the opposite error, a tag on a type that a public signature uses.
    for (const tree of ['dist/types', 'dist/types-cjs']) {
      const files = readdirSync(resolve(root, tree), {
        recursive: true,
        encoding: 'utf8'
      }).filter(path => /\.d\.c?ts$/.test(path));
      expect(files.length).toBeGreaterThan(0);
      expect(
        files.filter(path =>
          readFileSync(resolve(root, tree, path), 'utf8').includes('@internal')
        )
      ).toEqual([]);
    }
  });
});
