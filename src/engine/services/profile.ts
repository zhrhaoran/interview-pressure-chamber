import {
  resumeProfileSchema,
  type ExtractProfileInput,
  type ResumeProfile,
} from "../../contracts/interview";
import { EngineError } from "../errors";
import { extractProfilePrompt } from "../prompts";
import type { JsonLlmClient } from "../providers/openAiCompatible";

export async function extractProfile(
  client: JsonLlmClient,
  input: ExtractProfileInput,
): Promise<ResumeProfile> {
  if (!input.resumeText.trim()) {
    throw new EngineError(
      "E_PARSE_FAIL",
      "简历内容为空，请上传文件或粘贴文本",
      false,
    );
  }

  const groundedSchema = resumeProfileSchema.superRefine((profile, context) => {
    for (const claim of profile.riskyClaims) {
      if (!input.resumeText.includes(claim.text)) {
        context.addIssue({
          code: "custom",
          message: `风险表述不在简历原文中：${claim.text}`,
        });
      }
    }
    for (const project of profile.projects) {
      for (const metric of project.metrics ?? []) {
        if (!input.resumeText.includes(metric)) {
          context.addIssue({
            code: "custom",
            message: `量化表述不在简历原文中：${metric}`,
          });
        }
      }
    }
  });

  return client.completeJson({
    operation: "extractProfile",
    apiKey: input.apiKey,
    messages: extractProfilePrompt(input.resumeText),
    temperature: 0.2,
    schema: groundedSchema,
  });
}
