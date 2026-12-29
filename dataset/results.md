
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
| tiny-patch (minified) | 3756 | 50.828μs | 39.374μs |
| tiny-patch | 6705 | 51.264μs | 36.927μs |
| JDR | 6705 | 255.296μs | 154.558μs |
| Fast-JSON-Patch | 6705 | 44.164μs | 38.238μs |
| rfc6902 | 6705 | 22059.68μs | 12905.416μs |
| jiff | 10167 | 176.896μs | 138.929μs |
| JSON8 patch | 15511 | 1.409μs | 2.025μs |

### Stackoverflow

| ![Size of the computed patches for the dataset Stackoverflow](./graphs/Stackoverflow/size.svg) | ![Time to compute the patches for the dataset Stackoverflow](./graphs/Stackoverflow/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 2042 | 50.342μs | 38.74μs |
| tiny-patch | 2262 | 55.463μs | 44.976μs |
| rfc6902 | 2262 | 8174.483μs | 5429.592μs |
| JDR | 2297 | 174.413μs | 95.435μs |
| jiff | 2349 | 130.107μs | 101.394μs |
| JSON8 patch | 11749 | 4.097μs | 3.55μs |
| Fast-JSON-Patch | 23622 | 41.119μs | 45.443μs |

### Twitter

| ![Size of the computed patches for the dataset Twitter](./graphs/Twitter/size.svg) | ![Time to compute the patches for the dataset Twitter](./graphs/Twitter/duration.svg) |
| --- | --- |
| a) Patch size | b) Diff time |

#### Averages
| Library | Patch Size Avg (bytes) | Diff-time Avg (Node) | Diff-time Avg (Bun) |
| ------- | ---------------------- | ------------------ | ------------------ |
| tiny-patch (minified) | 3885 | 314.876μs | 236.038μs |
| tiny-patch | 4898 | 338.246μs | 242.414μs |
| rfc6902 | 4900 | 88672.357μs | 58532.436μs |
| JDR | 21704 | 1693.766μs | 1065.251μs |
| Fast-JSON-Patch | 37745 | 303.235μs | 298.353μs |
| jiff | 51080 | 864.894μs | 681.385μs |
| JSON8 patch | 88479 | 12.55μs | 10.796μs |

## Hardware
- Manufacturer: Intel
- Brand: XEON® PLATINUM 8573C
- Speed: 3GHz

## Runtimes
- Node: 24.24.0
- Bun: 1.5.0
