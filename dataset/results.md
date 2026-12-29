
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
| tiny-patch (minified) | 3756 | 51.927μs | 40.059μs |
| tiny-patch | 6705 | 51.777μs | 39.58μs |
| JDR | 6705 | 278.322μs | 153.334μs |
| Fast-JSON-Patch | 6705 | 49.968μs | 35.842μs |
| rfc6902 | 6705 | 24009.306μs | 12683.131μs |
| jiff | 10167 | 196.792μs | 135.333μs |
| JSON8 patch | 15511 | 1.188μs | 2.242μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 2042 | 50.813μs | 40.335μs |
| tiny-patch | 2262 | 53.104μs | 40.572μs |
| rfc6902 | 2262 | 8774.248μs | 5269.909μs |
| JDR | 2297 | 209.641μs | 89.816μs |
| jiff | 2349 | 140.79μs | 98.373μs |
| JSON8 patch | 11749 | 3.36μs | 2.527μs |
| Fast-JSON-Patch | 23622 | 41.084μs | 37.434μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 3885 | 328.72μs | 256.914μs |
| tiny-patch | 4898 | 322.043μs | 264.751μs |
| rfc6902 | 4900 | 92483.979μs | 56093.871μs |
| JDR | 21704 | 1497.508μs | 1085.436μs |
| Fast-JSON-Patch | 37745 | 313.652μs | 257.113μs |
| jiff | 51080 | 931.573μs | 666.584μs |
| JSON8 patch | 88479 | 11.729μs | 10.315μs |

## Hardware
- Manufacturer: AMD
- Brand: EPYC 7763 64-Core Processor
- Speed: 2.45GHz

## Runtimes
- Node: 24.24.0
- Bun: 1.5.0
