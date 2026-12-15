export type LlmModelId = "gemini-3-flash" | "deepseek-v4-pro";

export interface LlmConfig {
  model: LlmModelId;
  apiKey: string;
  confirmed: boolean;
}

export const LLM_MODELS: {
  id: LlmModelId;
  label: string;
  provider: string;
  apiModel: string;
  desc: string;
}[] = [
  {
    id: "gemini-3-flash",
    label: "gemini 3 flash",
    provider: "Google Gemini API",
    apiModel: "gemini-3-flash-preview",
    desc: "低延迟多模态推理，适合快速产线节拍诊断与排程建议",
  },
  {
    id: "deepseek-v4-pro",
    label: "deepseek-v4-pro",
    provider: "DeepSeek API",
    apiModel: "deepseek-v4-pro",
    desc: "深度逻辑与运筹分析能力，适合复杂约束推导与调度规划",
  },
];

export async function callBrowserLlm(
  config: LlmConfig,
  params: {
    systemInstruction: string;
    prompt: string;
  }
): Promise<string> {
  const key = config.apiKey.trim();
  if (!config.confirmed || !key) {
    throw new Error("所有大模型调用必须先输入 API-Key 并点击“确认大模型”。");
  }

  if (config.model === "gemini-3-flash") {
    const url =
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent";
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: params.systemInstruction }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: params.prompt }],
          },
        ],
      }),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg =
        data?.error?.message || `Gemini API 返回错误状态 (${resp.status})`;
      throw new Error(msg);
    }

    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || "")
        .join("")
        .trim() || "";

    if (!text) {
      throw new Error("gemini 3 flash 未返回有效回答文本。");
    }
    return text;
  }

  // deepseek-v4-pro via OpenAI-compatible browser endpoint
  const resp = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: "deepseek-v4-pro",
      messages: [
        { role: "system", content: params.systemInstruction },
        { role: "user", content: params.prompt },
      ],
    }),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg =
      data?.error?.message || `DeepSeek API 返回错误状态 (${resp.status})`;
    throw new Error(msg);
  }

  const text = data?.choices?.[0]?.message?.content?.trim() || "";
  if (!text) {
    throw new Error("deepseek-v4-pro 未返回有效回答文本。");
  }
  return text;
}
