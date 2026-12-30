[![npm package](https://img.shields.io/npm/v/tiny-patch.svg)](https://www.npmjs.com/package/tiny-patch)
[![documentation](https://img.shields.io/badge/documentation-yes-brightgreen.svg) ](https://github.com/hollandjake/tiny-patch/blob/main/README.md)
[![licence](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/hollandjake/tiny-patch/blob/main/LICENSE)

# Tiny-Patch

> Implementation of JSONPatch (RFC6902) with diff and patch support, 
> optimized for performance in a JS environment,
> with support for a minified output to reduce bandwidth
> Also offers "diff" functionality to creating patches without `Object.observe`

## Installation

```sh
npm install tiny-patch
```

### Import into your script

```ts
const { diff, apply } = require('tiny-patch');
```

or

```ts
import { diff, apply } from 'tiny-patch';
```

or in browser (with UMD)

```html

<script src="https://unpkg.com/tiny-patch"></script>

<script>
    const {diff, apply} = tinypatch;
</script>
```

## Usage

### Calculate diff between two objects

```ts
diff({ first: 'Jake' }, { first: 'Jake', last: 'Holland' });
// [{op: 'add', path: '/last', value: 'Holland'}]
```

### Apply a patch

```ts
const obj = { first: 'Jake' };
const patch = [{op: 'add', path: '/last', value: 'Holland'}];
apply(obj, patch);
// { first: 'Jake', last: 'Holland' }
```

## Performance

Want to know how this library performs compared to others?

| ![Size of the computed patches for the dataset Xignite](./dataset/graphs/Xignite/size.svg) | ![Time to compute the patches for the dataset Xignite](./dataset/graphs/Xignite/duration.svg) |
|--------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------------------------|
| a) Patch size                                                                              | b) Diff time                                                                                  |

Full details can be found in this [report](./dataset/results.md)

### The benchmarks of Fast-JSON-Patch

These are the [benchmarks](https://github.com/Starcounter-Jack/JSON-Patch/tree/master/test/spec) that
[Fast-JSON-Patch](https://github.com/Starcounter-Jack/JSON-Patch) (MIT, © Joachim Wester) uses for itself, run on both
libraries. They are median times per call, so lower is better.

| ![Time per apply on Node](./dataset/graphs/Fast-JSON-Patch/apply-node.svg) | ![Time per apply on Bun](./dataset/graphs/Fast-JSON-Patch/apply-bun.svg) |
|----------------------------------------------------------------------------|--------------------------------------------------------------------------|
| a) `apply` on Node                                                         | b) `apply` on Bun                                                        |
| ![Time per diff on Node](./dataset/graphs/Fast-JSON-Patch/diff-node.svg)   | ![Time per diff on Bun](./dataset/graphs/Fast-JSON-Patch/diff-bun.svg)   |
| c) `diff` on Node                                                          | d) `diff` on Bun                                                         |

Fast-JSON-Patch runs with its defaults: it changes the document, puts the values of the patch into it, and does not check
that paths exist. tiny-patch always checks the patch, and only does the first two if you ask for it (see [`apply`](#api)).

The `diff` benchmarks only measure time, and none of them adds, removes or moves elements of an array. For documents that
do, tiny-patch creates much smaller patches: see the patch sizes in the [report](./dataset/results.md).

- Every run gets a new document. The original ones reuse a single document, so for example `remove` has nothing left to
  remove after the first run.
- `generate` compares a document with an earlier copy, and then updates that copy. With tiny-patch, that is `diff`
  followed by `apply`.
- The benchmarks with `invertible = true` are left out, because tiny-patch has no such option.

## API

### `diff(input: Json | undefined, output: Json | undefined, opts?: DiffOptions): Patch`

<details>
<summary>Optional <code>DiffOptions</code> argument</summary>

#### `opts.hash(val: Json): number`

Optional user defined hash function, allowing you to provide a tracking identifier for an element in an array.
By default, this is a deep hash on the value to deduplicate collisions, 
however if you wanted to track elements using something like an `id` field,
then even if there were changes on that element it will still be tracked as a move operation (and then an edit).

#### `opts.transform = 'maximize'`

Configure whether to transform the output patch into `minify`, `maximize`, by default it will return a maximized patch,
but for a further byte reduction you can minify it.

</details>

Returns a list of operations (a JSON Patch) comprised of the operations to transform `oldJson` into `newJson`.

For array transformations we attempt to reduce the size of operations by matching equal elements by hash, to determine `move` and `copy` operations which could occur (rather than full replacements). Only the elements that are out of order are moved. This started from the [JDR algorithm](https://github.com/caohanyang/json_diff_rfc6902/blob/master/Algorithm.pdf), but no longer follows it. This enables full operation support for arrays.

### `apply(target: Json | undefined, patch: Patch, opts?: ApplyOpts): any`

<details>
<summary>Optional <code>ApplyOpts</code> argument</summary>

#### `opts.preserveKeyOrder = false`

When a "move" op renames a key within the same parent object, preserve the key's original
position instead of moving it to the end (the standard remove+add behavior). Disabled by
default since it costs an extra rebuild of the parent object.

#### `opts.mutate = false`

Change `target` itself instead of a deep copy of it. This saves the time and memory of the copy, which is
most of the work when a small patch changes a large document.

```ts
let doc = { first: 'Jake' };
doc = apply(doc, [{ op: 'add', path: '/last', value: 'Holland' }], { mutate: true });
```

- Always use the returned value. An operation on the root (path `""`) can return a different value than `target`.
- If an operation fails, the changes of the operations before it stay in `target`. The failed operation changes nothing.
- `target` must not be frozen, and must not use the same object in two places: a change to one would show in both.
- The patch is never changed, and its values are still copied into the document, unless you set `opts.reusePatchValues`.

#### `opts.reusePatchValues = false`

Put the values of the patch into the document itself instead of deep copies of them. This is faster when a patch adds
or replaces large objects or arrays. It works with and without `mutate`.

Only use it for a patch you don't need afterwards, such as one you just parsed: the document shares its values, so
later changes to the document also change the patch, and applying it again can give a different result. The values must
not be frozen, and the patch must not use the same object in two places.

</details>

Takes a given patch and applies the operations to a deep copy of the target (or to the target itself with `opts.mutate`),
it returns the final modified outcome of all the patches.

A value of `undefined` is a special root case in which a delete operation has taken place on the root.

If any of the operations fail, an error is thrown with details as to what happened.

Pointers follow RFC 6901: on an array, `-` is the position after the last element, so only `add` and the target of `move` and `copy` accept it, and `~` must be followed by `0` or `1`.

Every key is ordinary data, including `__proto__` and `constructor`. Pointers only find keys of the document itself, never inherited ones, so a patch can't cause prototype pollution.

## Untrusted input

Documents and patches can be of any depth, and `diff` and `apply` do not limit their size. Three things to know when they come from someone you do not trust:

- **A small patch can create a very large document.** JSON Patch allows `copy` to copy any value, so each `copy` can double the document: 20 of them, in 831 bytes, create a million objects. Limit the number of `copy` operations you accept, or run `apply` where running out of memory does no harm.
- **The result can have a key called `__proto__`,** as with `JSON.parse`. It is harmless there, but code that copies keys with `target[key] = value`, such as a simple deep merge, would change a prototype with it.
- **`opts.hash` can be called for every level of nested arrays.** If it reads the whole value, the time grows with depth times size. Read only what identifies a value, such as its `id`. The default hash does not have this problem.

## Homepage

You can find more about this on [GitHub](https://github.com/hollandjake/tiny-patch).

## Contributing

Contributions, issues and feature requests are welcome!

Feel free to check [issues page](https://github.com/hollandjake/tiny-patch/issues).

## Credits

Thanks to [rfc6902](https://github.com/chbrown/rfc6902) and [json-diff-rfc6902](https://github.com/caohanyang/json_diff_rfc6902) for the inspiration

## Authors

- **[Jake Holland](https://github.com/hollandjake)**

See also the list of [contributors](https://github.com/hollandjake/tiny-patch/contributors) who participated in this
project.

## License

This project is [MIT](https://github.com/hollandjake/tiny-patch/blob/main/LICENSE) licensed.
