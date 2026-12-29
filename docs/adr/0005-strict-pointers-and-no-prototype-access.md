# Strict pointers and no prototype access

Patches can come from untrusted sources, so a pointer that contains `__proto__` throws instead of being followed, which would allow prototype pollution. A `__proto__` key inside a value is still plain data: it is copied with `defineProperty`, because assigning it would change the prototype.

Array indices must be written as RFC 6901 defines them, so `01`, `1e0` and ` 1` are rejected. `replace` rejects `-`, which refers to the element after the last one and would otherwise overwrite the last element.

An empty string is a valid key, so `/` refers to that key and only an empty pointer refers to the whole document. `/` used to mean the whole document too, which made `diff` create patches that replaced it by accident.
- A value can not be moved into itself, as RFC 6902 says. In an array this used to be accepted: after the removal the next element took its place, so the value ended up in there.
