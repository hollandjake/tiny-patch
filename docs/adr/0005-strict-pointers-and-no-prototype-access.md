# Strict pointers and no prototype access

Patches can come from untrusted sources, so a pointer only finds keys of the document itself. Following an inherited key such as `__proto__` or `constructor` would allow prototype pollution. A key with such a name is plain data: it is written with `defineProperty`, because assigning `__proto__` would change the prototype.

Pointers that contain `__proto__` used to be rejected. RFC 6901 allows any key, and `diff` created patches for such keys that `apply` then refused. There is no option like `banPrototypeModifications` of `fast-json-patch`: turning that off changes the prototype of every object, and still loses a `__proto__` key of the document.

Other code can add its own keys to `Object.prototype`, and `for in` lists those too. `apply` and `diff` then copied them into the result, and a key that held an object made `diff` replace the whole document. `deepClone`, `hash`, `diff` and renames now check once per call whether there are such keys, and only then use the slower code that skips them. Checking every key made hashing up to 26% slower on Node, and checking once per object made `diff` up to 35% slower.

Array indices must be written as RFC 6901 defines them, so `01`, `1e0` and ` 1` are rejected. `-` refers to the element after the last one, which never exists, so only `add` and the target of `move` and `copy` accept it. It used to mean the last element for every operation except `replace`.

`~` must be followed by `0` or `1`. Other escapes used to be read as plain text, so a key could be written in two ways.

An empty string is a valid key, so `/` refers to that key and only an empty pointer refers to the whole document. `/` used to mean the whole document too, which made `diff` create patches that replaced it by accident.
- A value can not be moved into itself, as RFC 6902 says. In an array this used to be accepted: after the removal the next element took its place, so the value ended up in there.
