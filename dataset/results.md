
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
| tiny-patch (minified) | 3756 | 40.572μs |
| tiny-patch | 6705 | 46.983μs |
| JDR | 6705 | 77.279μs |
| Fast-JSON-Patch | 6705 | 15.833μs |
| rfc6902 | 6705 | 4578.189μs |
| jiff | 10167 | 60.194μs |
| JSON8 patch | 15511 | 1.584μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg |
| ------- | ---------------------- | ------------------ |
| tiny-patch (minified) | 2077 | 22.7μs |
| rfc6902 | 2262 | 1842.296μs |
| tiny-patch | 2297 | 26.112μs |
| JDR | 2297 | 51.617μs |
| jiff | 2349 | 43.406μs |
| JSON8 patch | 11749 | 3.815μs |
| Fast-JSON-Patch | 23622 | 19.584μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg |
| ------- | ---------------------- | ------------------ |
| rfc6902 | 4900 | 19419.192μs |
| tiny-patch (minified) | 17276 | 198.158μs |
| JDR | 21704 | 488.112μs |
| tiny-patch | 21714 | 210.922μs |
| Fast-JSON-Patch | 37745 | 122.358μs |
| jiff | 51080 | 238.958μs |
| JSON8 patch | 88479 | 7.64μs |

## Hardware
- Manufacturer: Apple
- Brand: M4 Pro
- Speed: 2.4GHz
