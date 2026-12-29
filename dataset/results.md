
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
| tiny-patch (minified) | 3756 | 43.185μs | 26.407μs |
| tiny-patch | 6705 | 42.629μs | 25.644μs |
| JDR | 6705 | 132.359μs | 73.727μs |
| Fast-JSON-Patch | 6705 | 21.483μs | 16.228μs |
| rfc6902 | 6705 | 8791.603μs | 4696.149μs |
| jiff | 10167 | 90.19μs | 59.862μs |
| JSON8 patch | 15511 | 1.247μs | 3.032μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 2042 | 26.446μs | 18.071μs |
| tiny-patch | 2262 | 28.399μs | 19.89μs |
| rfc6902 | 2262 | 3148.026μs | 1959.65μs |
| JDR | 2297 | 87.273μs | 50.694μs |
| jiff | 2349 | 63.595μs | 38.336μs |
| JSON8 patch | 11749 | 1.709μs | 1.466μs |
| Fast-JSON-Patch | 23622 | 22.123μs | 16.898μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 3885 | 237.004μs | 150.845μs |
| tiny-patch | 4898 | 243.427μs | 153.487μs |
| rfc6902 | 4900 | 34189.566μs | 20705.711μs |
| JDR | 21704 | 673.033μs | 479.569μs |
| Fast-JSON-Patch | 37745 | 153.709μs | 117.606μs |
| jiff | 51080 | 397.469μs | 244.391μs |
| JSON8 patch | 88479 | 6.458μs | 5.533μs |

## Hardware
- Manufacturer: Apple
- Brand: M4 Pro
- Speed: 2.4GHz

## Runtimes
- Node: 22.15.0
- Bun: 1.5.0
