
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
| tiny-patch (minified) | 3756 | 60.046μs |
| tiny-patch | 6705 | 65.595μs |
| JDR | 6705 | 123.774μs |
| Fast-JSON-Patch | 6705 | 27.91μs |
| rfc6902 | 6705 | 9335.772μs |
| jiff | 10167 | 103.289μs |
| JSON8 patch | 15511 | 2.332μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg |
| ------- | ---------------------- | ------------------ |
| tiny-patch (minified) | 2042 | 35.036μs |
| tiny-patch | 2262 | 42.298μs |
| rfc6902 | 2262 | 3987.679μs |
| JDR | 2297 | 84.509μs |
| jiff | 2349 | 73.247μs |
| JSON8 patch | 11749 | 5.722μs |
| Fast-JSON-Patch | 23622 | 32.98μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg |
| ------- | ---------------------- | ------------------ |
| tiny-patch (minified) | 3885 | 267.172μs |
| tiny-patch | 4898 | 316.221μs |
| rfc6902 | 4900 | 40454.792μs |
| JDR | 21704 | 835.701μs |
| Fast-JSON-Patch | 37745 | 216.019μs |
| jiff | 51080 | 482.426μs |
| JSON8 patch | 88479 | 11.362μs |

## Hardware
- Manufacturer: Intel
- Brand: Xeon® 6975P-C
- Speed: 0GHz
