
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
| tiny-patch (minified) | 3756 | 36.184μs | 28.323μs |
| tiny-patch | 6705 | 37.621μs | 31.053μs |
| JDR | 6705 | 190.486μs | 112.869μs |
| Fast-JSON-Patch | 6705 | 32.75μs | 25.798μs |
| rfc6902 | 6705 | 15882.094μs | 9375.418μs |
| jiff | 10167 | 134.146μs | 96.822μs |
| JSON8 patch | 15511 | 1.138μs | 1.546μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 2042 | 40.348μs | 32.571μs |
| tiny-patch | 2262 | 43.653μs | 36.756μs |
| rfc6902 | 2262 | 5981.683μs | 3947.908μs |
| JDR | 2297 | 130.661μs | 73.801μs |
| jiff | 2349 | 92.644μs | 72.191μs |
| JSON8 patch | 11749 | 2.722μs | 2.832μs |
| Fast-JSON-Patch | 23622 | 29.675μs | 28.528μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 3885 | 242.683μs | 181.762μs |
| tiny-patch | 4898 | 251.232μs | 186.306μs |
| rfc6902 | 4900 | 65264.332μs | 41558.692μs |
| JDR | 21704 | 1081.757μs | 783.949μs |
| Fast-JSON-Patch | 37745 | 231.408μs | 187.104μs |
| jiff | 51080 | 673.007μs | 466.473μs |
| JSON8 patch | 88479 | 9.64μs | 8.913μs |

## Hardware
- Manufacturer: Intel
- Brand: Xeon® 6975P-C

## Runtimes
- Node: 24.24.0
- Bun: 1.5.0
