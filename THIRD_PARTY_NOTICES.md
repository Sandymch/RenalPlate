# Third-party notices

## Qwen3-VL-4B-Instruct

| Item | Details |
| --- | --- |
| Provider | Qwen |
| Model | `Qwen/Qwen3-VL-4B-Instruct` |
| Source | [Official model repository on Hugging Face](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct) |
| License | [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| Use | RenalPlate self-hosts the model to suggest food names and portion estimates from meal photos. |

The [inference service](model-service/inference.py) loads a packaged checkpoint and uses a [RenalPlate prompt](model-service/prompt.txt). The service performs inference only. This repository does not include the model weights. The packaged weights have not been independently verified against the upstream checkpoint.

RenalPlate’s [all-rights-reserved notice](LICENSE) applies only to original project materials. The model remains subject to its own license.

### Redistributing model weights

The [packaged model image](infra/model-service/Dockerfile.baked) includes the checkpoint. Before sharing a weight-bearing image or download, include the full Apache License 2.0 text with the distribution, preserve applicable upstream notices and include any required attribution from an upstream `NOTICE` file. Mark modified files prominently. See [Section 4 of the license](https://www.apache.org/licenses/LICENSE-2.0).
