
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
| tiny-patch (minified) | 3756 | 79.528μs | 54.699μs |
| tiny-patch | 6705 | 80.56μs | 60.111μs |
| JDR | 6705 | 257.818μs | 135.584μs |
| Fast-JSON-Patch | 6705 | 38.377μs | 30.833μs |
| rfc6902 | 6705 | 17529.182μs | 9689.181μs |
| jiff | 10167 | 158.151μs | 113.146μs |
| JSON8 patch | 15511 | 2.278μs | 2.452μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 2042 | 47.066μs | 36.631μs |
| tiny-patch | 2262 | 53.294μs | 42.837μs |
| rfc6902 | 2262 | 6367.211μs | 4004.342μs |
| JDR | 2297 | 175.277μs | 83.89μs |
| jiff | 2349 | 112.768μs | 74.35μs |
| JSON8 patch | 11749 | 4.519μs | 6.34μs |
| Fast-JSON-Patch | 23622 | 33.438μs | 34.348μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 3885 | 364.038μs | 281.884μs |
| tiny-patch | 4898 | 398.71μs | 290.768μs |
| rfc6902 | 4900 | 69477.755μs | 42194.7μs |
| JDR | 21704 | 1351.95μs | 914.882μs |
| Fast-JSON-Patch | 37745 | 267.025μs | 225.583μs |
| jiff | 51080 | 719.042μs | 561.846μs |
| JSON8 patch | 88479 | 11.908μs | 14.827μs |

## Hardware
- Manufacturer: AMD
- Brand: EPYC 9V74 80-Core Processor
- Speed: 0GHz

## Runtimes
- Node: 24.24.0
- Bun: 1.5.0
