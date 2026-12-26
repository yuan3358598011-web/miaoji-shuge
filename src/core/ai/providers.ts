import type { AiProviderConfig } from '../domain/types';
import { bridgeFetch } from '../platform/nativeBridge';

export const PROVIDER_PRESETS: Array<Omit<AiProviderConfig, 'apiKey' | 'isActive'>> = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    inputPricePerMillionCny: 2,
    cachedInputPricePerMillionCny: 0.5,
    outputPricePerMillionCny: 8,
    maxTokensPerTask: 60000,
    dailyTokenBudget: 200000,
  },
  {
    id: 'openai',
    name: 'OpenAI',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    inputPricePerMillionCny: 1.1,
    cachedInputPricePerMillionCny: 0.55,
    outputPricePerMillionCny: 4.4,
    maxTokensPerTask: 80000,
    dailyTokenBudget: 250000,
  },
  {
    id: 'qwen',
    name: '通义千问 (Qwen)',
    protocol: 'openai',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    inputPricePerMillionCny: 0.8,
    cachedInputPricePerMillionCny: 0.16,
    outputPricePerMillionCny: 2,
    maxTokensPerTask: 80000,
    dailyTokenBudget: 300000,
  },
  {
    id: 'kimi',
    name: 'Kimi (Moonshot)',
    protocol: 'openai',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    inputPricePerMillionCny: 12,
    cachedInputPricePerMillionCny: 2.4,
    outputPricePerMillionCny: 12,
    maxTokensPerTask: 40000,
    dailyTokenBudget: 120000,
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    protocol: 'openai',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3',
    inputPricePerMillionCny: 2,
    cachedInputPricePerMillionCny: 0.5,
    outputPricePerMillionCny: 8,
    maxTokensPerTask: 60000,
    dailyTokenBudget: 200000,
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    protocol: 'openai',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash',
    inputPricePerMillionCny: 0.1,
    cachedInputPricePerMillionCny: 0.05,
    outputPricePerMillionCny: 0.1,
    maxTokensPerTask: 100000,
    dailyTokenBudget: 500000,
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-3-5-sonnet-20241022',
    inputPricePerMillionCny: 21,
    cachedInputPricePerMillionCny: 2.1,
    outputPricePerMillionCny: 105,
    maxTokensPerTask: 40000,
    dailyTokenBudget: 100000,
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.0-flash',
    inputPricePerMillionCny: 0.72,
    cachedInputPricePerMillionCny: 0.18,
    outputPricePerMillionCny: 2.9,
    maxTokensPerTask: 80000,
    dailyTokenBudget: 300000,
  },
  {
    id: 'ollama',
    name: '本地 Ollama',
    protocol: 'openai',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:7b',
    inputPricePerMillionCny: 0,
    cachedInputPricePerMillionCny: 0,
    outputPricePerMillionCny: 0,
    maxTokensPerTask: 500000,
    dailyTokenBudget: 2000000,
  },
];

export interface LlmCallResult {
  text: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

function applyProxy(url: string, proxyUrl?: string): string {
  const clean = proxyUrl?.trim();
  if (!clean) return url;
  return `${clean.replace(/\/+$/, '')}?url=${encodeURIComponent(url)}`;
}

/**
 * Multi-protocol caller preserving frozen static system prefix & reporting KV-cache token hits.
 * Zero silent retries on error to protect user budget.
 */
export async function callProviderChat(
  provider: AiProviderConfig,
  systemPrefixFrozen: string,
  userMessage: string
): Promise<LlmCallResult> {
  const base = provider.baseUrl.replace(/\/+$/, '');

  if (provider.protocol === 'anthropic') {
    const endpoint = applyProxy(`${base}/v1/messages`, provider.corsProxyUrl);
    const res = await bridgeFetch({
      url: endpoint,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': provider.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: provider.model,
        max_tokens: 2400,
        temperature: 0.2,
        system: [
          {
            type: 'text',
            text: systemPrefixFrozen,
            cache_control: { type: 'ephemeral' },
          },
        ],
        messages: [{ role: 'user', content: userMessage }],
      }),
      timeoutMs: 60000,
    });
    if (!res.ok) throw new Error(`Claude 接口错误（HTTP ${res.status}）：${res.body.slice(0, 180)}`);
    const data = JSON.parse(res.body) as {
      content?: Array<{ text?: string }>;
      usage?: { input_tokens?: number; cache_read_input_tokens?: number; output_tokens?: number };
    };
    return {
      text: data.content?.[0]?.text ?? '',
      inputTokens: (data.usage?.input_tokens ?? 0) + (data.usage?.cache_read_input_tokens ?? 0),
      cachedInputTokens: data.usage?.cache_read_input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
    };
  }

  if (provider.protocol === 'gemini') {
    const endpoint = applyProxy(
      `${base}/models/${encodeURIComponent(provider.model)}:generateContent?key=${encodeURIComponent(provider.apiKey)}`,
      provider.corsProxyUrl
    );
    const res = await bridgeFetch({
      url: endpoint,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrefixFrozen }] },
        contents: [{ role: 'user', parts: [{ text: userMessage }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
      }),
      timeoutMs: 60000,
    });
    if (!res.ok) throw new Error(`Gemini 接口错误（HTTP ${res.status}）：${res.body.slice(0, 180)}`);
    const data = JSON.parse(res.body) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; cachedContentTokenCount?: number; candidatesTokenCount?: number };
    };
    return {
      text: data.candidates?.[0]?.content?.parts?.[0]?.text ?? '',
      inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
      cachedInputTokens: data.usageMetadata?.cachedContentTokenCount ?? 0,
      outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
    };
  }

  // OpenAI-compatible protocol (DeepSeek, OpenAI, Qwen, Kimi, SiliconFlow, Zhipu, Ollama)
  const endpoint = applyProxy(`${base}/chat/completions`, provider.corsProxyUrl);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
  const res = await bridgeFetch({
    url: endpoint,
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: provider.model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrefixFrozen },
        { role: 'user', content: userMessage },
      ],
    }),
    timeoutMs: 60000,
  });
  if (!res.ok) throw new Error(`模型接口错误（HTTP ${res.status}）：${res.body.slice(0, 180)}`);
  const data = JSON.parse(res.body) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      prompt_cache_hit_tokens?: number;
      prompt_tokens_details?: { cached_tokens?: number };
    };
  };
  const cached = data.usage?.prompt_cache_hit_tokens ?? data.usage?.prompt_tokens_details?.cached_tokens ?? 0;
  return {
    text: data.choices?.[0]?.message?.content ?? '',
    inputTokens: data.usage?.prompt_tokens ?? 0,
    cachedInputTokens: cached,
    outputTokens: data.usage?.completion_tokens ?? 0,
  };
}

export async function fetchProviderModels(provider: AiProviderConfig): Promise<string[]> {
  if (provider.protocol === 'anthropic') {
    return ['claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022', 'claude-3-7-sonnet-20250219'];
  }
  if (provider.protocol === 'gemini') {
    return ['gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-pro'];
  }
  const base = provider.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = {};
  if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
  const res = await bridgeFetch({
    url: applyProxy(`${base}/models`, provider.corsProxyUrl),
    method: 'GET',
    headers,
    timeoutMs: 10000,
  });
  if (!res.ok) throw new Error(`获取模型列表失败（HTTP ${res.status}）`);
  const json = JSON.parse(res.body) as { data?: Array<{ id?: string }> };
  return (json.data ?? []).map((m) => m.id ?? '').filter(Boolean);
}

export async function testProviderConnectivity(provider: AiProviderConfig): Promise<{ ok: boolean; message: string }> {
  try {
    const out = await callProviderChat(provider, '你是连通测试助手，只返回JSON：{"ok":true}', 'ping');
    return out.text ? { ok: true, message: `连接成功（消耗 ${out.inputTokens + out.outputTokens} tokens）` } : { ok: false, message: '接口返回为空' };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : '连接失败' };
  }
}
