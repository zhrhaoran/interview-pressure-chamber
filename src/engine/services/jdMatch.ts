import type {
  JDRequirement,
  MatchJDInput,
  MatchJDOutput,
  ResumeProfile,
} from "../../contracts/interview";
import { EngineError } from "../errors";
import {
  matchJDPrompt,
  splitJDPrompt,
  type JdCandidate,
} from "../prompts";
import type { JsonLlmClient } from "../providers/openAiCompatible";
import { jdDraftSchema, jdMatchResultSchema } from "./schemas";

function tokenize(text: string): Set<string> {
  const tokens = new Set<string>();
  const parts = text.toLowerCase().match(/[a-z][a-z0-9+#.-]*|[\u4e00-\u9fff]+|\d+(?:\.\d+)?%?/g) ?? [];
  for (const part of parts) {
    if (/^[\u4e00-\u9fff]+$/.test(part)) {
      if (part.length <= 4) tokens.add(part);
      for (let index = 0; index < part.length - 1; index += 1) {
        tokens.add(part.slice(index, index + 2));
      }
    } else {
      tokens.add(part);
    }
  }
  return tokens;
}

function profileChunks(profile: ResumeProfile): string[] {
  const chunks: string[] = [];
  for (const project of profile.projects) {
    chunks.push(project.title, project.description, ...(project.metrics ?? []));
  }
  if (profile.skills.length) chunks.push(profile.skills.join("、"));
  if (profile.basics.targetRole) chunks.push(profile.basics.targetRole);
  return [...new Set(chunks.filter(Boolean))];
}

function retrieveCandidates(
  requirement: string,
  chunks: string[],
): string[] {
  const tokens = tokenize(requirement);
  return chunks
    .map((chunk) => {
      let score = 0;
      for (const token of tokens) {
        if (chunk.toLowerCase().includes(token)) score += token.length;
      }
      return { chunk, score };
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 3)
    .map((item) => item.chunk);
}

export async function matchJD(
  client: JsonLlmClient,
  input: MatchJDInput,
): Promise<MatchJDOutput> {
  if (!input.jdText.trim()) {
    throw new EngineError(
      "E_PARSE_FAIL",
      "岗位 JD 内容为空，请粘贴后重试",
      false,
    );
  }

  const draft = await client.completeJson({
    operation: "splitJD",
    apiKey: input.apiKey,
    messages: splitJDPrompt(input.jdText),
    temperature: 0.2,
    schema: jdDraftSchema,
  });
  const chunks = profileChunks(input.profile);
  const candidates: JdCandidate[] = draft.requirements.map((item, index) => ({
    id: `req-${index + 1}`,
    text: item.text,
    candidates: retrieveCandidates(item.text, chunks),
  }));

  if (candidates.every((item) => item.candidates.length === 0)) {
    return {
      requirements: candidates.map(({ id, text }) => ({
        id,
        text,
        match: "missing",
      })),
    };
  }

  const groundedSchema = jdMatchResultSchema.superRefine((result, context) => {
    const expected = new Map(candidates.map((item) => [item.id, item]));
    const seen = new Set<string>();
    for (const item of result.requirements) {
      const candidate = expected.get(item.id);
      if (!candidate || seen.has(item.id)) {
        context.addIssue({ code: "custom", message: `未知或重复 JD id：${item.id}` });
        continue;
      }
      seen.add(item.id);
      if (item.match === "missing") {
        if (item.evidence) {
          context.addIssue({ code: "custom", message: "缺失项不得包含证据" });
        }
      } else if (!item.evidence || !candidate.candidates.includes(item.evidence)) {
        context.addIssue({ code: "custom", message: `证据不是候选原文：${item.id}` });
      }
    }
    if (seen.size !== expected.size) {
      context.addIssue({ code: "custom", message: "JD 匹配结果数量不完整" });
    }
  });

  const result = await client.completeJson({
    operation: "matchJD",
    apiKey: input.apiKey,
    messages: matchJDPrompt(candidates),
    temperature: 0.2,
    schema: groundedSchema,
  });
  const resultById = new Map(result.requirements.map((item) => [item.id, item]));
  const requirements: JDRequirement[] = candidates.map((candidate) => {
    const matched = resultById.get(candidate.id)!;
    return {
      id: candidate.id,
      text: candidate.text,
      match: matched.match,
      ...(matched.evidence ? { evidence: matched.evidence } : {}),
    };
  });
  return { requirements };
}
