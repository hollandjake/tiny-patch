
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
| tiny-patch (minified) | 3756 | 79.377μs | 52.866μs |
| tiny-patch | 6705 | 80.745μs | 49.239μs |
| JDR | 6705 | 278.25μs | 151.949μs |
| Fast-JSON-Patch | 6705 | 46.298μs | 38.006μs |
| rfc6902 | 6705 | 23967.438μs | 12663.535μs |
| jiff | 10167 | 192.874μs | 128.225μs |
| JSON8 patch | 15511 | 1.15μs | 1.36μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 2042 | 50.556μs | 40.151μs |
| tiny-patch | 2262 | 52.34μs | 40.684μs |
| rfc6902 | 2262 | 8774.636μs | 5174.067μs |
| JDR | 2297 | 211.686μs | 89.404μs |
| jiff | 2349 | 135.83μs | 100.616μs |
| JSON8 patch | 11749 | 3.209μs | 2.613μs |
| Fast-JSON-Patch | 23622 | 40.782μs | 36.955μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 3885 | 419.975μs | 333.97μs |
| tiny-patch | 4898 | 433.835μs | 346.989μs |
| rfc6902 | 4900 | 92105.076μs | 55382.781μs |
| JDR | 21704 | 1549.657μs | 1016.656μs |
| Fast-JSON-Patch | 37745 | 311.728μs | 248.581μs |
| jiff | 51080 | 921.345μs | 678.503μs |
| JSON8 patch | 88479 | 11.181μs | 10.386μs |

## Hardware
- Manufacturer: AMD
- Brand: EPYC 7763 64-Core Processor
- Speed: 2.45GHz

## Runtimes
- Node: 24.24.0
- Bun: 1.5.0
