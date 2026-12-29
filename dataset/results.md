
# Results

This document outlines the performance of the different available algorithms against the
[JSON diff dataset](https://github.com/caohanyang/json_diff_rfc6902/tree/master/dataset)

## Results

Documented below is the performance of the different available algorithms against each dataset

Version 1.2.0 of tiny-patch is measured in the same run, to show how it has changed since. Differences of less than about 10% are noise.


### Xignite

| ![Size of the computed patches for the dataset Xignite](./graphs/Xignite/size.svg) | ![Time to compute the patches for the dataset Xignite](./graphs/Xignite/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 3756 | 42.036μs | 25.755μs |
| tiny-patch | 6705 | 41.859μs | 26.928μs |
| tiny-patch 1.2.0 | 6705 | 65.2μs | 39.522μs |
| JDR | 6705 | 131.993μs | 71.253μs |
| Fast-JSON-Patch | 6705 | 22.585μs | 14.249μs |
| rfc6902 | 6705 | 8677.227μs | 4681.485μs |
| jiff | 10167 | 88.349μs | 60.503μs |
| JSON8 patch | 15511 | 1.173μs | 0.911μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 2042 | 26.268μs | 18.351μs |
| tiny-patch | 2262 | 26.907μs | 19.868μs |
| rfc6902 | 2262 | 3034.867μs | 1956.137μs |
| tiny-patch 1.2.0 | 2297 | 42.574μs | 26.359μs |
| JDR | 2297 | 83.913μs | 47.911μs |
| jiff | 2349 | 60.922μs | 40.459μs |
| JSON8 patch | 11749 | 1.619μs | 1.454μs |
| Fast-JSON-Patch | 23622 | 19.823μs | 15.723μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 3885 | 236.559μs | 143.458μs |
| tiny-patch | 4898 | 246.013μs | 148.657μs |
| rfc6902 | 4900 | 34275.728μs | 20552.208μs |
| tiny-patch 1.2.0 | 21704 | 353.623μs | 196.281μs |
| JDR | 21704 | 676.017μs | 481.411μs |
| Fast-JSON-Patch | 37745 | 155.579μs | 97.854μs |
| jiff | 51080 | 393.137μs | 248.983μs |
| JSON8 patch | 88479 | 6.177μs | 5.411μs |

## Hardware
- Manufacturer: Apple
- Brand: M4 Pro
- Speed: 2.4GHz

## Runtimes
- Node: 22.15.0
- Bun: 1.5.0
