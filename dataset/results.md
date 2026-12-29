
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
| Library | Patch Size Avg (bytes) | Diff-time Avg |
| ------- | ---------------------- | ------------------ |
| tiny-patch (minified) | 3756 | 56.45μs |
| tiny-patch | 6705 | 63.899μs |
| JDR | 6705 | 114.494μs |
| Fast-JSON-Patch | 6705 | 25.336μs |
| rfc6902 | 6705 | 7066.635μs |
| jiff | 10167 | 89.202μs |
| JSON8 patch | 15511 | 2.231μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg |
| ------- | ---------------------- | ------------------ |
| tiny-patch (minified) | 2077 | 30.074μs |
| rfc6902 | 2262 | 2884.193μs |
| tiny-patch | 2297 | 34.046μs |
| JDR | 2297 | 65.08μs |
| jiff | 2349 | 55.606μs |
| JSON8 patch | 11749 | 3.966μs |
| Fast-JSON-Patch | 23622 | 24.03μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg |
| ------- | ---------------------- | ------------------ |
| rfc6902 | 4900 | 30658.471μs |
| tiny-patch (minified) | 17276 | 299.707μs |
| JDR | 21704 | 733.851μs |
| tiny-patch | 21714 | 308.106μs |
| Fast-JSON-Patch | 37745 | 167.928μs |
| jiff | 51080 | 454.173μs |
| JSON8 patch | 88479 | 11.059μs |

## Hardware
- Manufacturer: AMD
- Brand: EPYC 9V45 96-Core Processor
- Speed: 0GHz
