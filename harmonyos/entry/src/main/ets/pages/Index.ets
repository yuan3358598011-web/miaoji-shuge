import { webview } from '@kit.ArkWeb';
import { http } from '@kit.NetworkKit';
import { rcp } from '@kit.RemoteCommunicationKit';
import { fileIo } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { common } from '@kit.AbilityKit';

interface BridgeHttpRequest {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

interface BridgeHttpResponse {
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  body: string;
}

class HarmonyNativeBridge {
  private filesDir: string = '';

  setFilesDir(filesDir: string): void {
    this.filesDir = filesDir;
  }

  getPlatform(): string {
    return 'harmonyos';
  }

  private resolveSafePath(name: string): string {
    if (!this.filesDir) {
      throw new Error('HarmonyOS filesDir is not initialized yet');
    }
    const cleanName = name.replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
    return `${this.filesDir}/${cleanName}`;
  }

  async httpRequest(req: BridgeHttpRequest): Promise<BridgeHttpResponse> {
    const upperMethod = (req.method ?? 'GET').toUpperCase();
    const timeoutMs = req.timeoutMs ?? 15000;

    if (upperMethod === 'PROPFIND') {
      return this.sendPropfindRequest(req, timeoutMs);
    }

    const client = http.createHttp();
    try {
      const methodMap: Record<string, http.RequestMethod> = {
        GET: http.RequestMethod.GET,
        POST: http.RequestMethod.POST,
        PUT: http.RequestMethod.PUT,
        DELETE: http.RequestMethod.DELETE,
        OPTIONS: http.RequestMethod.OPTIONS,
        HEAD: http.RequestMethod.HEAD,
      };
      const method = methodMap[upperMethod] ?? http.RequestMethod.GET;
      const response = await client.request(req.url, {
        method,
        header: req.headers ?? {},
        extraData: req.body,
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
        expectDataType: http.HttpDataType.STRING,
      });

      const headers: Record<string, string> = {};
      if (response.header && typeof response.header === 'object') {
        const rawHeaders = response.header as Record<string, Object>;
        for (const key of Object.keys(rawHeaders)) {
          headers[key.toLowerCase()] = String(rawHeaders[key]);
        }
      }

      const status = response.responseCode;
      const body = typeof response.result === 'string'
        ? response.result
        : JSON.stringify(response.result ?? '');

      return {
        status,
        ok: status >= 200 && status < 300,
        headers,
        body,
      };
    } finally {
      client.destroy();
    }
  }

  private async sendPropfindRequest(req: BridgeHttpRequest, timeoutMs: number): Promise<BridgeHttpResponse> {
    const session = rcp.createSession({
      requestConfiguration: {
        transfer: {
          timeout: {
            connectMs: timeoutMs,
            transferMs: timeoutMs,
          },
        },
      },
    });
    try {
      const request = new rcp.Request(
        req.url,
        'PROPFIND',
        req.headers ?? {},
        req.body ?? ''
      );
      const response = await session.fetch(request);
      const headers: Record<string, string> = {};
      if (response.headers) {
        const rawHeaders = response.headers as Record<string, Object>;
        for (const key of Object.keys(rawHeaders)) {
          headers[key.toLowerCase()] = String(rawHeaders[key]);
        }
      }
      const status = response.statusCode;
      const body = response.toString() ?? '';
      return {
        status,
        ok: status >= 200 && status < 300,
        headers,
        body,
      };
    } finally {
      session.close();
    }
  }

  async saveFile(name: string, base64: string): Promise<string> {
    const filePath = this.resolveSafePath(name);
    const helper = new util.Base64Helper();
    const bytes = helper.decodeSync(base64);
    const file = fileIo.openSync(filePath, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC);
    try {
      fileIo.writeSync(file.fd, bytes.buffer);
    } finally {
      fileIo.closeSync(file);
    }
    return filePath;
  }

  async readFile(name: string): Promise<string | null> {
    const filePath = this.resolveSafePath(name);
    if (!fileIo.accessSync(filePath)) {
      return null;
    }
    const stat = fileIo.statSync(filePath);
    const file = fileIo.openSync(filePath, fileIo.OpenMode.READ_ONLY);
    try {
      const buf = new ArrayBuffer(stat.size);
      fileIo.readSync(file.fd, buf);
      const helper = new util.Base64Helper();
      return helper.encodeToStringSync(new Uint8Array(buf));
    } finally {
      fileIo.closeSync(file);
    }
  }

  async deleteFile(name: string): Promise<void> {
    const filePath = this.resolveSafePath(name);
    if (fileIo.accessSync(filePath)) {
      fileIo.unlinkSync(filePath);
    }
  }
}

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  private nativeBridge: HarmonyNativeBridge = new HarmonyNativeBridge();

  aboutToAppear(): void {
    try {
      const hostContext = this.getUIContext().getHostContext() as common.UIAbilityContext | undefined;
      if (hostContext?.filesDir) {
        this.nativeBridge.setFilesDir(hostContext.filesDir);
      }
    } catch {
      // Ignore if host context is unavailable in previewer
    }
  }

  build() {
    Column() {
      Web({ src: $rawfile('www/index.html'), controller: this.controller })
        .width('100%')
        .height('100%')
        .domStorageAccess(true)
        .fileAccess(true)
        .javaScriptAccess(true)
        .javaScriptProxy({
          object: this.nativeBridge,
          name: '__NATIVE_BRIDGE__',
          methodList: ['getPlatform'],
          asyncMethodList: ['httpRequest', 'saveFile', 'readFile', 'deleteFile'],
          controller: this.controller,
        })
    }
    .width('100%')
    .height('100%')
  }
}
