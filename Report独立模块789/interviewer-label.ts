const ROLE_LABEL: Record<string, string> = {
  tech: "技术面试官",
  hr: "HR 面试官",
  director: "总监面试官",
};

export function interviewerLabel(id: string): string {
  const key = (id ?? "").trim();
  if (!key) return "面试官";
  if (/[\u4e00-\u9fa5]/.test(key)) return key;

  const token = key.replace(/^interviewer[-_]/i, "").toLowerCase();
  return ROLE_LABEL[token] ?? key;
}