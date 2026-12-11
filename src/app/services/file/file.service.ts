import { Injectable } from '@angular/core';
import { Platform } from '@ionic/angular/platform';
import { BinaryContent } from '@trailence/utils/binary-content';
import { IFileService, OpenFileRequest } from './file.interface';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('file.service');

@Injectable({
  providedIn: 'root'
})
export class FileService implements IFileService {

  constructor(
    private readonly platform: Platform
  ) {
  }

  public openFileDialog<P,T>(request: OpenFileRequest<P,T>): void {
    if (this.tryOpenFileWithBrowserMethod(request)) {
      return;
    }
    if (this.tryWithHiddenInputFile(request)) {
      return;
    }
  }

  private tryOpenFileWithBrowserMethod<P,T>(r: OpenFileRequest<P,T>): boolean {
    if (!this.platform.is('desktop') && !this.platform.is('mobileweb')) {
      return false;
    }
    if (typeof (globalThis as any).showOpenFilePicker !== 'function') {
      return false;
    }
    if (globalThis.navigator.webdriver) {
      return false;
    }
    const accept: any = {};
    for (const type of r.types) {
      accept[type.mime] = type.extensions.map(ext => '.' + ext);
    }
    try {
      (globalThis as any).showOpenFilePicker({
        types: [{description: r.description, accept}],
        multiple: r.multiple
      }).then((files: FileSystemFileHandle[]) =>
        r.onstartreading(files.length)
        .then(fromStartReading => {
          const results: T[] = [];
          const errors: any[] = [];
          const readNext = (index: number) => {
            const onerror = (e: any) => {
              errors.push(e);
              if (index === files.length - 1) {
                setTimeout(() => r.ondone(fromStartReading, results, errors), 0);
              } else {
                setTimeout(() => readNext(index + 1), 0);
              }
            };
            files[index].getFile()
            .then(async file => {
              try {
                const fileContent = await file.arrayBuffer()
                const result = await r.onfileread(index, files.length, fromStartReading, files[index].name, fileContent)
                results.push(result);
                if (index === files.length - 1) {
                  setTimeout(() => r.ondone(fromStartReading, results, errors), 0);
                } else {
                  setTimeout(() => readNext(index + 1), 0);
                }
              } catch (e) { onerror(e); }
            }).catch(onerror);
          };
          setTimeout(() => readNext(0), 0);
        })
      )
      .catch((e: any) => {
        if (e instanceof DOMException) {
          // ignore error if user abort
          logger.info('Open file dialog: ', e)
        } else {
          r.ondone(undefined, [], [e]);
        }
      });
      return true;
    } catch (e) { // NOSONAR
      return false;
    }
  }

  private tryWithHiddenInputFile<P,T>(r: OpenFileRequest<P,T>): boolean {
    const input = document.createElement('INPUT') as HTMLInputElement;
    input.type = 'file';
    input.multiple = r.multiple;
    input.accept = [...r.types.map(t => t.mime), ...r.types.flatMap(t => t.extensions.map(ext => '.' + ext))].join(',');
    input.style.position = 'fixed';
    input.style.top = '-10000px';
    input.style.left = '-10000px';
    input.addEventListener('change', () => {
      if (input.files && input.files.length > 0) {
        r.onstartreading(input.files.length).then(fromStartReading => {
          const results: T[] = [];
          const errors: any[] = [];
          const readNext = (index: number) => {
            const onerror = (e: any) => {
              input.remove();
              errors.push(e);
              if (index === input.files!.length - 1) {
                setTimeout(() => r.ondone(fromStartReading, results, errors), 0);
              } else {
                setTimeout(() => readNext(index + 1), 0);
              }
            };
            input.files![index].arrayBuffer().then(fileContent => {
              r.onfileread(index, input.files!.length, fromStartReading, input.files![index].name, fileContent)
              .then(result => {
                results.push(result);
                if (index === input.files!.length - 1) {
                  setTimeout(() => {
                    r.ondone(fromStartReading, results, errors);
                    input.remove();
                  }, 0);
                } else {
                  setTimeout(() => readNext(index + 1), 0);
                }
              })
              .catch(onerror);
            }).catch(onerror);
          };
          setTimeout(() => readNext(0), 0);
        }).catch((e: any) => { input.remove(); r.ondone(undefined, [], [e]); });
      }
    });
    document.documentElement.appendChild(input);
    if (!globalThis.navigator.webdriver) {
      const click = new MouseEvent('click');
      input.dispatchEvent(click);
    }
    return true;
  }

  public saveBinaryData(filename: string, data: BinaryContent): Promise<boolean> {
    return data.toBlob().then(
      blob => {
        const url = globalThis.URL.createObjectURL(blob);
        const a = document.createElement('a');
        document.documentElement.appendChild(a);
        a.setAttribute('style', 'display: none');
        a.href = url;
        a.download = filename;
        a.click();
        globalThis.URL.revokeObjectURL(url);
        a.remove();
        return true;
      }
    );
  }

  public saveZip(filename: string, contentProvider: () => Promise<{ filename: string; data: BinaryContent; } | null>): Promise<boolean> {
    return this.internalSaveZip(filename, contentProvider);
  }

  private async internalSaveZip(filename: string, contentProvider: () => Promise<{ filename: string; data: BinaryContent; } | null>) {
    const JSZip = await import('jszip');
    const zip = new JSZip.default();
    let nextFile: { filename: string; data: BinaryContent; } | null;
    while ((nextFile = await contentProvider()) !== null) { // NOSONAR
      let data = nextFile.data.toRaw();
      if (!data) data = await nextFile.data.toBlob();
      zip.file(nextFile.filename, data, {
        base64: typeof data === 'string',
        binary: true
      });
    }
    const blob = await zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
    });
    return await this.saveBinaryData(filename, new BinaryContent(blob));
  }
}
