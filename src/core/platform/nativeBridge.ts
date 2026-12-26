export interface BridgeHttpRequest {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PROPFIND';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface BridgeHttpResponse {
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  body: string;
}

export interface NativeBridge {
  platform?: 'web' | 'android' | 'harmonyos';
  getPlatform?(): 'web' | 'android' | 'harmonyos';
  httpRequest(req: BridgeHttpRequest): Promise<BridgeHttpResponse>;
  saveFile?(name: string, base64: string): Promise<string>;
  readFile?(name: string): Promise<string | null>;
  deleteFile?(name: string): Promise<void>;
  secureGet?(key: string): Promise<string | null>;
  secureSet?(key: string, value: string): Promise<void>;
}

declare global {
  interface Window {
    __NATIVE_BRIDGE__?: NativeBridge;
  }
}

export function getBridgePlatform(): 'web' | 'android' | 'harmonyos' {
  if (typeof window !== 'undefined' && window.__NATIVE_BRIDGE__) {
    return (
      window.__NATIVE_BRIDGE__.getPlatform?.() ??
      window.__NATIVE_BRIDGE__.platform ??
      'web'
    );
  }
  return 'web';
}

export async function bridgeFetch(req: BridgeHttpRequest): Promise<BridgeHttpResponse> {
  if (typeof window !== 'undefined' && window.__NATIVE_BRIDGE__?.httpRequest) {
    return window.__NATIVE_BRIDGE__.httpRequest(req);
  }
  const controller = new AbortController();
  const timer = req.timeoutMs ? setTimeout(() => controller.abort(), req.timeoutMs) : undefined;
  try {
    const res = await fetch(req.url, {
      method: req.method ?? 'GET',
      headers: req.headers,
      body: req.body,
      signal: controller.signal,
    });
    const text = await res.text();
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    return { status: res.status, ok: res.ok, headers, body: text };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}
