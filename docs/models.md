# Model selection

ToFaRev runs one Token Factory model per review. Use `@tofarev help` to see the review commands and deployed model aliases.

## Request a model for one review

Add `model=` on the same line as the review command.

```text
@tofarev review model=glm
@tofarev review model=glm-5.3-flash
@tofarev review model=kimi
/tofarev review model="deepseek v4.1 flash"
```

`model=glm` selects the exact ID under `models.glm.latest`. A versioned alias always selects its own exact ID.
ToFaRev accepts registered provider IDs and unambiguous legacy selectors, such as `glm 5.3` and `z.ai/glm 5.3`.
Spaces around `=` and quoted model values are valid. Selectors use up to 64 characters and match without regard to case.

## Maintain the model registry

The Bot workflow uses `models.yaml` from its pinned commit. Each family has one `latest` ID and its versioned aliases. Every `latest` ID also has a versioned entry in the same family. Keep selectors unique across families.

Update the YAML and advance the Caller workflow pin to promote a new release. The Chrome extension reads the same deployed registry. [Registry](../models.yaml)

## Examples

| Selectors | Model |
| --- | --- |
| `glm`, `glm-5.4`, `zai-org/GLM-5.4` | `zai-org/GLM-5.4` |
| `glm 5.3`, `glm-5.3`, `z.ai/glm 5.3` | `zai-org/GLM-5.3` |
| `glm-5.3-flash`, `glm flash` | `zai-org/GLM-5.3-Flash` |
| `glm-5.2` | `zai-org/GLM-5.2` |
| `kimi`, `kimi-k3.1-pro` | `moonshotai/Kimi-K3.1-Pro` |
| `kimi k3`, `kimi-k3` | `moonshotai/Kimi-K3` |
| `deepseek`, `deepseek-v4.1-flash-1017`, `deepseek v4.1 flash` | `deepseek-ai/DeepSeek-V4.1-Flash-1017` |
| `deepseek-v4.1-flash-1017-fast` | `deepseek-ai/DeepSeek-V4.1-Flash-1017-fast` |
| `deepseek-v4-pro-0813` | `deepseek-ai/DeepSeek-V4-Pro-0813` |
| `glm 9` | Error with supported selectors |
| `flash` | Error with supported selectors |

## Default model

`@tofarev review` uses `glm` by default. The deployed `models.glm.latest` currently selects `zai-org/GLM-5.4`.
Set `model` in trusted configuration to change the default. A trusted exact provider ID bypasses selector matching.
The Digest writer defaults to `zai-org/GLM-5.3-Flash` and resolves selectors through the Token Factory catalog.

```json
{ "model": "zai-org/GLM-5.3" }
```

## Provider access and capacity

For an override, the Review job verifies the selected ID, tool support, and context size against the Token Factory catalog.
If selection or access fails, the status comment identifies the failure before inference can use another model.
The final report names the exact model that ran. [Reports](reports.md)

Pi uses the model's `context_length` for automatic compaction. When GLM-5.3-Flash is the trusted default, ToFaRev can use its documented 1,048,576-token context window.
The proxy uses `max_output_tokens` or `max_completion_tokens` when the catalog provides a response limit.
[GLM-5.3-Flash documentation](https://nebius.com/models/zai-org/GLM-5.3-Flash)
