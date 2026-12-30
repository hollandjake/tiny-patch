# Changelog

## [2.1.1](https://github.com/hollandjake/tiny-patch/compare/v2.1.0...v2.1.1) (2026-12-30)


### Bug Fixes

* give PointerError its own name ([c0b61a9](https://github.com/hollandjake/tiny-patch/commit/c0b61a97c0cb6f7161f721f691cc4a8b43358d7d))
* tell custom hashes apart beyond 32 bits ([c0b61a9](https://github.com/hollandjake/tiny-patch/commit/c0b61a97c0cb6f7161f721f691cc4a8b43358d7d))


### Performance Improvements

* apply patches that remove and add keys in turn faster on Bun ([c0b61a9](https://github.com/hollandjake/tiny-patch/commit/c0b61a97c0cb6f7161f721f691cc4a8b43358d7d))
* clone lists of objects faster on Bun ([c0b61a9](https://github.com/hollandjake/tiny-patch/commit/c0b61a97c0cb6f7161f721f691cc4a8b43358d7d))
* move renamed objects, and remove or document unexplained code ([c0b61a9](https://github.com/hollandjake/tiny-patch/commit/c0b61a97c0cb6f7161f721f691cc4a8b43358d7d))

## [2.1.0](https://github.com/hollandjake/tiny-patch/compare/v2.0.5...v2.1.0) (2026-12-30)


### Features

* add mutate and reusePatchValues options to apply ([f427a09](https://github.com/hollandjake/tiny-patch/commit/f427a091dc2c8d3d2d4813926838b9b7a7a89ea6))


### Bug Fixes

* follow the RFC for every pointer ([26968cf](https://github.com/hollandjake/tiny-patch/commit/26968cf6e43c1239f5a8a386a379fa683e193063))
* ignore keys that other code adds to Object.prototype ([26968cf](https://github.com/hollandjake/tiny-patch/commit/26968cf6e43c1239f5a8a386a379fa683e193063))


### Performance Improvements

* escape and unescape pointer keys in one loop ([26968cf](https://github.com/hollandjake/tiny-patch/commit/26968cf6e43c1239f5a8a386a379fa683e193063))
* make diff and apply faster for small documents and patches ([f427a09](https://github.com/hollandjake/tiny-patch/commit/f427a091dc2c8d3d2d4813926838b9b7a7a89ea6))

## [2.0.5](https://github.com/hollandjake/tiny-patch/compare/v2.0.4...v2.0.5) (2026-12-29)


### Performance Improvements

* find moved values with one lookup table instead of two ([554dfed](https://github.com/hollandjake/tiny-patch/commit/554dfed7cfdfd71d0c2f4858402542996f89713f))

## [2.0.4](https://github.com/hollandjake/tiny-patch/compare/v2.0.3...v2.0.4) (2026-12-29)


### Bug Fixes

* find the target of a move after removing the element with preserveKeyOrder ([4b83f71](https://github.com/hollandjake/tiny-patch/commit/4b83f71f88914563d002b9f65186bff623d9d281)), refs [#70](https://github.com/hollandjake/tiny-patch/issues/70)
* keep chosen values from slowing diff down ([f6362c7](https://github.com/hollandjake/tiny-patch/commit/f6362c7d96a9602c0b94a93054a7bc569c5f34c8))
* reject moving a value into itself ([900df76](https://github.com/hollandjake/tiny-patch/commit/900df76933cdcbd1c25619fc8d36cc3f55c866ce)), refs [#71](https://github.com/hollandjake/tiny-patch/issues/71)
* throw the library's own errors for values without text ([2d107ca](https://github.com/hollandjake/tiny-patch/commit/2d107cae00870389e497f5f07577d3e916659177)), refs [#69](https://github.com/hollandjake/tiny-patch/issues/69)


### Performance Improvements

* make the bundle smaller ([4fe5f29](https://github.com/hollandjake/tiny-patch/commit/4fe5f29e3ff3a095ea4022c202f29314ce62ae6a))
* only index removed values once a key is added ([c72fd1a](https://github.com/hollandjake/tiny-patch/commit/c72fd1afb69d77ce374c28508b261a704b5d7d9d))
* only protect maps in diff once they are large ([c97feb1](https://github.com/hollandjake/tiny-patch/commit/c97feb1d3f99517b194b600308d3187d3a6a5ec5))

## [2.0.3](https://github.com/hollandjake/tiny-patch/compare/v2.0.2...v2.0.3) (2026-12-29)


### Performance Improvements

* apply scattered changes to long arrays in blocks ([fde2e2d](https://github.com/hollandjake/tiny-patch/commit/fde2e2d0223f461ab71ad981fc97a37d7dffc0a2))
* read pointers in one pass ([30b31b2](https://github.com/hollandjake/tiny-patch/commit/30b31b2e236e3b659d8e6cc81e7aea9112a3a944))
* tell changed rows apart by one key instead of hashing them ([5f5833f](https://github.com/hollandjake/tiny-patch/commit/5f5833f22f58e5154ab7a6d31c7eaffc244eda07))

## [2.0.2](https://github.com/hollandjake/tiny-patch/compare/v2.0.1...v2.0.2) (2026-12-29)


### Performance Improvements

* apply separated renames without rebuilding the object each time ([0984f66](https://github.com/hollandjake/tiny-patch/commit/0984f66aaa8c63f73e60e3c9c55a79e9994bf185))
* diff deeply nested arrays in linear time ([7114aee](https://github.com/hollandjake/tiny-patch/commit/7114aeeb67cb795db3823290452e16d340905092))
* find moves without scanning the patch for every object ([e20ceef](https://github.com/hollandjake/tiny-patch/commit/e20ceef7e4bd1a6f3bcd57cd66055b03a32b223b))

## [2.0.1](https://github.com/hollandjake/tiny-patch/compare/v2.0.0...v2.0.1) (2026-12-29)


### Bug Fixes

* support keys containing / or ~ on Node 11 to 14 ([285effa](https://github.com/hollandjake/tiny-patch/commit/285effadec9700288c1ff9c861c00a9c4f621143))


### Performance Improvements

* apply many changes to a large array in one pass ([90fdd23](https://github.com/hollandjake/tiny-patch/commit/90fdd23a6568960f9c4b3adc93f50d4a68aecf34))
* hash only the changed part of an array ([36b1587](https://github.com/hollandjake/tiny-patch/commit/36b15877dc706a23675fd2bc0d0dc54c91bccfa5))
* match repeated elements by their neighbours ([0cef82d](https://github.com/hollandjake/tiny-patch/commit/0cef82d265d89de61dd358029c37e157a443aa98))
* turn removed values into moves in linear time ([ec074a1](https://github.com/hollandjake/tiny-patch/commit/ec074a13092dcef8ae99d21f22d9c5c3bdfb2954))

## [2.0.0](https://github.com/hollandjake/tiny-patch/compare/v1.2.2...v2.0.0) (2026-12-29)


### ⚠ BREAKING CHANGES

* hash() returns different numbers than before for numbers, arrays and objects, so hashes stored from an earlier version no longer match.
* `diff` no longer follows the JDR algorithm for the order of array operations, so the same change can give different, usually fewer, operations. The patches are still valid RFC 6902.

### Performance Improvements

* apply runs of renames and new keys in one object together ([b12dd5d](https://github.com/hollandjake/tiny-patch/commit/b12dd5d8974a52dd1707910ddb14e6f7bd1527e9))
* compare nested changes once per diff ([e65093b](https://github.com/hollandjake/tiny-patch/commit/e65093bb070fa6cd836f1ae3ade3d221cb1186e7))
* compare objects key by key in deepEquals ([1e21b1e](https://github.com/hollandjake/tiny-patch/commit/1e21b1ef8f0139aaa57d1bbec06f01ec02fd317c))
* diff arrays with few changes without hashing them ([259361c](https://github.com/hollandjake/tiny-patch/commit/259361c741f669e52ce136a4f6836ed569233ae7))
* diff arrays with the fewest possible moves ([7871dbf](https://github.com/hollandjake/tiny-patch/commit/7871dbf1e6360c5aec5fa1e98d7065eab0863709))
* give different small objects different hashes ([51edbcb](https://github.com/hollandjake/tiny-patch/commit/51edbcb2d3a33765b0258fa1a57107acdbfd30fb))
* let bundlers drop unused parts of the ESM build ([d91edf2](https://github.com/hollandjake/tiny-patch/commit/d91edf26214aeef756a37032c265e85af858cfe5))

## [1.2.2](https://github.com/hollandjake/tiny-patch/compare/v1.2.1...v1.2.2) (2026-12-29)


### Bug Fixes

* create correct patches for containers inside arrays ([0ff70af](https://github.com/hollandjake/tiny-patch/commit/0ff70af4c360bb8e8ca09b54ebadaf0573bb180f))
* create correct patches when array elements share a hash ([5a2a181](https://github.com/hollandjake/tiny-patch/commit/5a2a1818cabd403f180a745e9c088e41962cd4c7)), refs [#26](https://github.com/hollandjake/tiny-patch/issues/26)
* diff between arrays and objects ([4d245ae](https://github.com/hollandjake/tiny-patch/commit/4d245ae4d6ebdd26c29c9bb9d0093a946f3154d6)), refs [#16](https://github.com/hollandjake/tiny-patch/issues/16)
* do not treat an object as equal to an array with the same keys ([16fd578](https://github.com/hollandjake/tiny-patch/commit/16fd57868638d8048be612b5a5426f00ab8d92b8))
* hash deep arrays the same when the stack overflows ([d8118d8](https://github.com/hollandjake/tiny-patch/commit/d8118d858e3865838bf41a3ee8e973d93af738b3)), refs [#33](https://github.com/hollandjake/tiny-patch/issues/33)
* keep the type of a readonly value in deepClone ([24aeb53](https://github.com/hollandjake/tiny-patch/commit/24aeb53adb1051adc2bb89c2463c33dbfcb759a2)), refs [#23](https://github.com/hollandjake/tiny-patch/issues/23)
* reject invalid pointers, array indices and missing replace targets ([f57cf6f](https://github.com/hollandjake/tiny-patch/commit/f57cf6f2eb805c9eea838427c711884fe90bed18)), refs [#10](https://github.com/hollandjake/tiny-patch/issues/10)
* treat - as an ordinary key of an object ([768502d](https://github.com/hollandjake/tiny-patch/commit/768502d9bb187251dd7a22770614d292ffff38f2)), refs [#32](https://github.com/hollandjake/tiny-patch/issues/32)
* treat an empty string as a key in pointers ([03cfb23](https://github.com/hollandjake/tiny-patch/commit/03cfb239cb7b2e9ea7d6d03a7e3cfc2ec7cb86ce)), refs [#19](https://github.com/hollandjake/tiny-patch/issues/19)


### Performance Improvements

* check pointers and array indices without a regex ([ba56c00](https://github.com/hollandjake/tiny-patch/commit/ba56c000c854a930560ff1a3e4aaf377b7b5bfd3))
* do not create helper functions for every array diff ([49e9ecd](https://github.com/hollandjake/tiny-patch/commit/49e9ecdddc6ac1e9140e704536930a105a246a76))
* look up added keys in diff without scanning ([33a5419](https://github.com/hollandjake/tiny-patch/commit/33a541956f11e0ebd36897c903109762bd74dea2))
* make reordering and extending large arrays near-linear ([be94021](https://github.com/hollandjake/tiny-patch/commit/be94021fb74d55d72d7da2c33589f9c0ecf19f22))
* rebuild an object once per run of renames ([c13f344](https://github.com/hollandjake/tiny-patch/commit/c13f344e6338354df036c9f8a2e39f12f93083dd))
* return remove operations as plain objects ([e7d88aa](https://github.com/hollandjake/tiny-patch/commit/e7d88aa08b16fcb1071732be9f45e9bdc22c79f7))
* run leading tests before copying the target in apply ([2713d5f](https://github.com/hollandjake/tiny-patch/commit/2713d5f8503e5beddefc5afb605564957e876ff6))
* skip unchanged parts of the documents in diff ([53ad67c](https://github.com/hollandjake/tiny-patch/commit/53ad67c38613e89bc15eeaff22c1bee57fef4eec))

## [1.2.1](https://github.com/hollandjake/tiny-patch/compare/v1.2.0...v1.2.1) (2026-12-29)


### Bug Fixes

* prevent prototype pollution when applying patches ([b7bb82e](https://github.com/hollandjake/tiny-patch/commit/b7bb82e91f81a0ed5b439599dea45c7d00e23232))


### Performance Improvements

* inline the __proto__ check when cloning objects ([94d4270](https://github.com/hollandjake/tiny-patch/commit/94d4270648cd53cb3de19bea7437e23f45d798ce))

## [1.2.0](https://github.com/hollandjake/tiny-patch/compare/v1.1.0...v1.2.0) (2026-07-25)


### Features

* add support for deeply readonly data ([d7764d4](https://github.com/hollandjake/tiny-patch/commit/d7764d43a1cec1b165572e17a5279c9c70f4c3a5))

## [1.1.0](https://github.com/hollandjake/tiny-patch/compare/v1.0.0...v1.1.0) (2026-07-24)


### Features

* now exports helper methods ([57a22ac](https://github.com/hollandjake/tiny-patch/commit/57a22acd694dd485f0c8a4b0899a0ed15682c440))

## 1.0.0 (2026-07-24)


### Features

* create apply and diff implementation of JDR ([15c60c3](https://github.com/hollandjake/tiny-patch/commit/15c60c34648c5357eb7aefb4e24a4e66ca2c92fd))
