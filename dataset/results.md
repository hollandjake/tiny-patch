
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
| tiny-patch (minified) | 3756 | 32.239μs | 23.912μs |
| tiny-patch | 6705 | 32.029μs | 25.079μs |
| JDR | 6705 | 212.329μs | 122.917μs |
| Fast-JSON-Patch | 6705 | 36.31μs | 26.172μs |
| rfc6902 | 6705 | 17058.415μs | 9613.942μs |
| jiff | 10167 | 150.54μs | 103.507μs |
| JSON8 patch | 15511 | 1.132μs | 1.378μs |

#### Applying the patches
Every library applies the patches that tiny-patch created. Libraries that copy the document leave the input as it was,
the others change it.

| Library | Input document | Apply-time Avg (Node) | Apply-time Avg (Bun) |
| ------- | -------------- | ------------------ | ------------------ |
| tiny-patch (mutate) | changed | 14.848μs | 14.416μs |
| tiny-patch (mutate, reusePatchValues) | changed | 14.858μs | 13.037μs |
| jiff (patchInPlace) | changed | 19.045μs | 26.121μs |
| Fast-JSON-Patch (mutateDocument) | changed | 22.989μs | 17.899μs |
| tiny-patch | copied | 26.823μs | 23.133μs |
| jiff | copied | 34.9μs | 38.787μs |
| rfc6902 | changed | 53.527μs | 34.576μs |
| Fast-JSON-Patch | copied | 102.218μs | 46.73μs |
| JSON8 patch | changed | 262.567μs | 84.733μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 2042 | 36.985μs | 28.606μs |
| tiny-patch | 2262 | 39.169μs | 32.459μs |
| rfc6902 | 2262 | 6326.916μs | 3986.311μs |
| JDR | 2297 | 158.833μs | 75.092μs |
| jiff | 2349 | 103.758μs | 81.543μs |
| JSON8 patch | 11749 | 2.767μs | 3.018μs |
| Fast-JSON-Patch | 23622 | 29.587μs | 26.27μs |

#### Applying the patches
Every library applies the patches that tiny-patch created. Libraries that copy the document leave the input as it was,
the others change it.

| Library | Input document | Apply-time Avg (Node) | Apply-time Avg (Bun) |
| ------- | -------------- | ------------------ | ------------------ |
| Fast-JSON-Patch (mutateDocument) | changed | 2.02μs | 1.831μs |
| tiny-patch (mutate, reusePatchValues) | changed | 2.235μs | 2.114μs |
| tiny-patch (mutate) | changed | 3.405μs | 2.856μs |
| jiff (patchInPlace) | changed | 4.444μs | 4.453μs |
| rfc6902 | changed | 6.967μs | 5.645μs |
| tiny-patch | copied | 10.003μs | 7.674μs |
| jiff | copied | 14.112μs | 11.997μs |
| JSON8 patch | changed | 26.96μs | 10.472μs |
| Fast-JSON-Patch | copied | 49.825μs | 18.369μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 3885 | 240.478μs | 147.378μs |
| tiny-patch | 4898 | 255.432μs | 169.313μs |
| rfc6902 | 4900 | 67857.552μs | 43507.319μs |
| JDR | 21704 | 1107.557μs | 891.73μs |
| Fast-JSON-Patch | 37745 | 242.026μs | 207.121μs |
| jiff | 51080 | 709.078μs | 553.795μs |
| JSON8 patch | 88479 | 9.388μs | 8.148μs |

#### Applying the patches
Every library applies the patches that tiny-patch created. Libraries that copy the document leave the input as it was,
the others change it.

| Library | Input document | Apply-time Avg (Node) | Apply-time Avg (Bun) |
| ------- | -------------- | ------------------ | ------------------ |
| tiny-patch (mutate, reusePatchValues) | changed | 11.532μs | 12.4μs |
| Fast-JSON-Patch (mutateDocument) | changed | 13.989μs | 13.79μs |
| tiny-patch (mutate) | changed | 15.232μs | 14.244μs |
| jiff (patchInPlace) | changed | 19.464μs | 32.751μs |
| rfc6902 | changed | 32.694μs | 27.717μs |
| JSON8 patch | changed | 137.011μs | 52.464μs |
| tiny-patch | copied | 149.425μs | 86.117μs |
| jiff | copied | 173.571μs | 108.593μs |
| Fast-JSON-Patch | copied | 587.984μs | 249.398μs |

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
| add operation | **79 ns** | 221 ns | 129 ns | 111 ns |
| remove operation | **254 ns** | 497 ns | 295 ns | 293 ns |
| replace operation | **83 ns** | 208 ns | 118 ns | 103 ns |
| move operation | 448 ns | 505 ns | 343 ns | **339 ns** |
| copy operation | 769 ns | 498 ns | 359 ns | **353 ns** |
| test operation | **110 ns** | 245 ns | 132 ns | 132 ns |

| Benchmark | Fast-JSON-Patch | tiny-patch |
| --- | ---: | ---: |
| generate operation | **1803 ns** | 2832 ns |
| generate operation and re-apply | **2749 ns** | 3567 ns |
| compare operation | 920 ns | **883 ns** |
| compare operation same but deep objects | 16 ns | **15 ns** |

### Bun

| Benchmark | Fast-JSON-Patch | tiny-patch | tiny-patch (mutate) | tiny-patch (mutate, reusePatchValues) |
| --- | ---: | ---: | ---: | ---: |
| add operation | **79 ns** | 227 ns | 150 ns | 104 ns |
| remove operation | **70 ns** | 181 ns | 99 ns | 98 ns |
| replace operation | **73 ns** | 218 ns | 148 ns | 103 ns |
| move operation | 524 ns | 400 ns | **306 ns** | 312 ns |
| copy operation | 630 ns | 381 ns | **283 ns** | 292 ns |
| test operation | **113 ns** | 183 ns | 127 ns | 128 ns |

| Benchmark | Fast-JSON-Patch | tiny-patch |
| --- | ---: | ---: |
| generate operation | 1548 ns | **1340 ns** |
| generate operation and re-apply | 2315 ns | **1867 ns** |
| compare operation | **471 ns** | 835 ns |
| compare operation same but deep objects | 18 ns | **16 ns** |

## Hardware
- Manufacturer: AMD
- Brand: EPYC 9V74 80-Core Processor

## Runtimes
- Node: 24.24.0
- Bun: 1.5.0
