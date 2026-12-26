import { bridgeFetch } from '../platform/nativeBridge';

export type PluginHookName =
  | 'onParseFile'
  | 'onExtractHighlights'
  | 'onSyncConnector'
  | 'onExport';

export type PluginRuntime = 'sandbox-js' | 'mcp-http';

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  runtime: PluginRuntime;
  hooks: PluginHookName[];
  enabled: boolean;
  /** For mcp-http runtime only */
  endpointUrl?: string;
  /** For sandbox-js runtime only — script runs in an isolated Web Worker with NO API key access */
  entryCode?: string;
}

export interface PluginInvokePayload {
  hook: PluginHookName;
  input: Record<string, unknown>;
}

export interface PluginInvokeResult {
  ok: boolean;
  data?: unknown;
  error?: string;
}

/**
 * Dual-mode PluginHost seam:
 * 1) `sandbox-js`: runs inside an isolated Web Worker using postMessage RPC.
 *    AI API keys and storage credentials are NEVER injected or reachable.
 * 2) `mcp-http`: invokes external JSON-RPC 2.0 HTTP tools (e.g. local Python/MCP server).
 */
export class PluginHost {
  private registry = new Map<string, PluginManifest>();

  register(manifest: PluginManifest): void {
    const sanitized: PluginManifest = { ...manifest };
    // Enforce zero-trust boundary: strip any accidental secret-looking field
    delete (sanitized as unknown as Record<string, unknown>)['apiKey'];
    this.registry.set(sanitized.id, sanitized);
  }

  unregister(pluginId: string): void {
    this.registry.delete(pluginId);
  }

  list(): PluginManifest[] {
    return Array.from(this.registry.values());
  }

  async invoke(pluginId: string, payload: PluginInvokePayload): Promise<PluginInvokeResult> {
    const manifest = this.registry.get(pluginId);
    if (!manifest) return { ok: false, error: `未找到插件：${pluginId}` };
    if (!manifest.enabled) return { ok: false, error: `插件未启用：${manifest.name}` };
    if (!manifest.hooks.includes(payload.hook)) {
      return { ok: false, error: `插件 ${manifest.name} 未声明钩子 ${payload.hook}` };
    }

    // Never forward sensitive fields into any plugin boundary
    const safeInput = stripSensitiveKeys(payload.input);

    if (manifest.runtime === 'mcp-http') {
      return this.invokeMcpHttp(manifest, payload.hook, safeInput);
    }
    return this.invokeSandboxWorker(manifest, payload.hook, safeInput);
  }

  private async invokeMcpHttp(
    manifest: PluginManifest,
    hook: PluginHookName,
    safeInput: Record<string, unknown>
  ): Promise<PluginInvokeResult> {
    if (!manifest.endpointUrl) {
      return { ok: false, error: 'MCP 插件缺少 endpointUrl' };
    }
    try {
      const res = await bridgeFetch({
        url: manifest.endpointUrl,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: `tools/${hook}`,
          params: safeInput,
        }),
        timeoutMs: 15000,
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const body = JSON.parse(res.body) as { result?: unknown; error?: { message?: string } };
      if (body.error) return { ok: false, error: body.error.message ?? 'MCP 调用错误' };
      return { ok: true, data: body.result };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'MCP 调用失败' };
    }
  }

  private invokeSandboxWorker(
    manifest: PluginManifest,
    hook: PluginHookName,
    safeInput: Record<string, unknown>
  ): Promise<PluginInvokeResult> {
    if (!manifest.entryCode) {
      return Promise.resolve({ ok: false, error: 'sandbox-js 插件缺少可执行脚本（当前仅注册接口槽位）' });
    }
    if (typeof Worker === 'undefined') {
      return Promise.resolve({ ok: false, error: '当前运行环境不支持 Web Worker 沙盒' });
    }
    const wrapper = `
      "use strict";
      self.onmessage = async (ev) => {
        try {
          const { hook, input } = ev.data;
          const exportsObj = {};
          const fn = new Function('exports', ${JSON.stringify(manifest.entryCode)});
          fn(exportsObj);
          const handler = exportsObj[hook];
          if (typeof handler !== 'function') {
            self.postMessage({ ok: false, error: 'Missing hook: ' + hook });
            return;
          }
          const data = await handler(input);
          self.postMessage({ ok: true, data });
        } catch (err) {
          self.postMessage({ ok: false, error: String(err) });
        }
      };
    `;
    const url = URL.createObjectURL(new Blob([wrapper], { type: 'text/javascript' }));
    const worker = new Worker(url);
    return new Promise<PluginInvokeResult>((resolve) => {
      const timer = setTimeout(() => {
        worker.terminate();
        URL.revokeObjectURL(url);
        resolve({ ok: false, error: '沙盒插件执行超时（5s）' });
      }, 5000);
      worker.onmessage = (ev: MessageEvent<PluginInvokeResult>) => {
        clearTimeout(timer);
        worker.terminate();
        URL.revokeObjectURL(url);
        resolve(ev.data);
      };
      worker.onerror = (ev) => {
        clearTimeout(timer);
        worker.terminate();
        URL.revokeObjectURL(url);
        resolve({ ok: false, error: ev.message || '沙盒异常终止' });
      };
      worker.postMessage({ hook, input: safeInput });
    });
  }
}

const SENSITIVE_KEY_RE = /api[_-]?key|token|password|secret/i;

export function stripSensitiveKeys(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_KEY_RE.test(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = stripSensitiveKeys(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export const defaultPluginHost = new PluginHost();

// Built-in seam descriptors so Settings can inspect the reserved dual-mode slots
defaultPluginHost.register({
  id: 'builtin-slot-sandbox-js',
  name: '本地沙盒 JS 插件槽位',
  version: '0.1.0-seam',
  description: '预留 Web Worker 隔离执行接口（物理隔绝 API 密钥，三端离线通用）',
  runtime: 'sandbox-js',
  hooks: ['onParseFile', 'onExtractHighlights', 'onExport'],
  enabled: false,
});

defaultPluginHost.register({
  id: 'builtin-slot-mcp-http',
  name: '外部 MCP / HTTP 工具槽位',
  version: '0.1.0-seam',
  description: '预留 JSON-RPC 2.0 外部工具协议（可对接本机 Python 或云端服务）',
  runtime: 'mcp-http',
  hooks: ['onSyncConnector', 'onExtractHighlights', 'onParseFile'],
  enabled: false,
});
