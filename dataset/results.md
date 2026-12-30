
# Results

This document outlines the performance of the different available algorithms against the
[JSON diff dataset](https://github.com/caohanyang/json_diff_rfc6902/tree/master/dataset)

## Results

Documented below is the performance of the different available algorithms against each dataset


### Xignite

| ![Size of the computed patches for the dataset Xignite](./graphs/Xignite/size.svg) | ![Time to compute the patches for the dataset Xignite](./graphs/Xignite/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 3756 | 39.562μs | 31.138μs |
| tiny-patch | 6705 | 38.963μs | 32.081μs |
| JDR | 6705 | 283.781μs | 156.166μs |
| Fast-JSON-Patch | 6705 | 46.92μs | 36.286μs |
| rfc6902 | 6705 | 24145.12μs | 13073.546μs |
| jiff | 10167 | 193.936μs | 135.284μs |
| JSON8 patch | 15511 | 1.295μs | 1.683μs |

#### Applying the patches
Every library applies the patches that tiny-patch created. Libraries that copy the document leave the input as it was,
the others change it.

| Library | Input document | Apply-time Avg (Node) | Apply-time Avg (Bun) |
| ------- | -------------- | ------------------ | ------------------ |
| tiny-patch (mutate, reusePatchValues) | changed | 25.232μs | 19.521μs |
| tiny-patch (mutate) | changed | 25.531μs | 21.428μs |
| jiff (patchInPlace) | changed | 35.332μs | 36.901μs |
| Fast-JSON-Patch (mutateDocument) | changed | 39.132μs | 24.846μs |
| tiny-patch | copied | 39.557μs | 31.484μs |
| jiff | copied | 55.719μs | 51.15μs |
| rfc6902 | changed | 81.109μs | 50.427μs |
| Fast-JSON-Patch | copied | 142.116μs | 62.569μs |
| JSON8 patch | changed | 355.697μs | 106.882μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 2042 | 48.814μs | 38.731μs |
| tiny-patch | 2262 | 51.176μs | 40.988μs |
| rfc6902 | 2262 | 8850.047μs | 5096.401μs |
| JDR | 2297 | 207.033μs | 96.705μs |
| jiff | 2349 | 134.633μs | 96.421μs |
| JSON8 patch | 11749 | 3.299μs | 2.778μs |
| Fast-JSON-Patch | 23622 | 41.592μs | 40.679μs |

#### Applying the patches
Every library applies the patches that tiny-patch created. Libraries that copy the document leave the input as it was,
the others change it.

| Library | Input document | Apply-time Avg (Node) | Apply-time Avg (Bun) |
| ------- | -------------- | ------------------ | ------------------ |
| Fast-JSON-Patch (mutateDocument) | changed | 3.074μs | 2.486μs |
| tiny-patch (mutate, reusePatchValues) | changed | 3.283μs | 2.827μs |
| tiny-patch (mutate) | changed | 5.001μs | 4.268μs |
| jiff (patchInPlace) | changed | 6.514μs | 7.866μs |
| rfc6902 | changed | 9.528μs | 7.062μs |
| tiny-patch | copied | 13.467μs | 9.51μs |
| jiff | copied | 18.527μs | 14.053μs |
| JSON8 patch | changed | 35.263μs | 12.132μs |
| Fast-JSON-Patch | copied | 68.015μs | 25.647μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 3885 | 317.008μs | 220.088μs |
| tiny-patch | 4898 | 323.589μs | 215.279μs |
| rfc6902 | 4900 | 93608.132μs | 54852.241μs |
| JDR | 21704 | 1578.139μs | 1119.962μs |
| Fast-JSON-Patch | 37745 | 315.461μs | 256.878μs |
| jiff | 51080 | 946.345μs | 658.703μs |
| JSON8 patch | 88479 | 11.42μs | 12.778μs |

#### Applying the patches
Every library applies the patches that tiny-patch created. Libraries that copy the document leave the input as it was,
the others change it.

| Library | Input document | Apply-time Avg (Node) | Apply-time Avg (Bun) |
| ------- | -------------- | ------------------ | ------------------ |
| tiny-patch (mutate, reusePatchValues) | changed | 16.545μs | 14.9μs |
| tiny-patch (mutate) | changed | 20.114μs | 36.032μs |
| Fast-JSON-Patch (mutateDocument) | changed | 21.447μs | 18.603μs |
| jiff (patchInPlace) | changed | 26.466μs | 24.716μs |
| rfc6902 | changed | 44.94μs | 35.867μs |
| tiny-patch | copied | 149.95μs | 95.132μs |
| JSON8 patch | changed | 185.608μs | 63.513μs |
| jiff | copied | 215.59μs | 146.857μs |
| Fast-JSON-Patch | copied | 775.114μs | 313.574μs |

## The benchmarks of Fast-JSON-Patch

These are the [benchmarks](https://github.com/Starcounter-Jack/JSON-Patch/tree/master/test/spec) that Fast-JSON-Patch
uses for itself. The [README](../README.md#the-benchmarks-of-fast-json-patch) explains how they are run. Times are the
median per call, and the fastest is bold.

| ![Time per apply on Node](./graphs/Fast-JSON-Patch/apply-node.svg) | ![Time per apply on Bun](./graphs/Fast-JSON-Patch/apply-bun.svg) |
| --- | --- |
| ![Time per diff on Node](./graphs/Fast-JSON-Patch/diff-node.svg) | ![Time per diff on Bun](./graphs/Fast-JSON-Patch/diff-bun.svg) |

### Node

| Benchmark | Fast-JSON-Patch | tiny-patch | tiny-patch (mutate) | tiny-patch (mutate, reusePatchValues) |
| --- | ---: | ---: | ---: | ---: |
| add operation | **113 ns** | 321 ns | 191 ns | 166 ns |
| remove operation | **345 ns** | 663 ns | 435 ns | 435 ns |
| replace operation | **128 ns** | 346 ns | 202 ns | 164 ns |
| move operation | 709 ns | 790 ns | **553 ns** | 555 ns |
| copy operation | 1120 ns | 763 ns | 570 ns | **568 ns** |
| test operation | **190 ns** | 390 ns | 231 ns | 227 ns |

| Benchmark | Fast-JSON-Patch | tiny-patch |
| --- | ---: | ---: |
| generate operation | 2629 ns | **2288 ns** |
| generate operation and re-apply | 4126 ns | **3286 ns** |
| compare operation | 1223 ns | **793 ns** |
| compare operation same but deep objects | 21 ns | **17 ns** |

### Bun

| Benchmark | Fast-JSON-Patch | tiny-patch | tiny-patch (mutate) | tiny-patch (mutate, reusePatchValues) |
| --- | ---: | ---: | ---: | ---: |
| add operation | **94 ns** | 279 ns | 202 ns | 123 ns |
| remove operation | **89 ns** | 274 ns | 125 ns | 129 ns |
| replace operation | **91 ns** | 287 ns | 207 ns | 121 ns |
| move operation | 735 ns | 616 ns | **471 ns** | 472 ns |
| copy operation | 860 ns | 557 ns | 432 ns | **431 ns** |
| test operation | **138 ns** | 227 ns | 155 ns | 162 ns |

| Benchmark | Fast-JSON-Patch | tiny-patch |
| --- | ---: | ---: |
| generate operation | 2194 ns | **1663 ns** |
| generate operation and re-apply | 3308 ns | **2355 ns** |
| compare operation | 639 ns | **439 ns** |
| compare operation same but deep objects | 23 ns | **18 ns** |

## Hardware
- Manufacturer: AMD
- Brand: EPYC 7763 64-Core Processor
- Speed: 2.45GHz

## Runtimes
- Node: 24.24.0
- Bun: 1.5.0
