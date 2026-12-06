// The test tree's generator, which the office reader tests borrow real Office files from.
declare module '*/testing/generate/formats.mjs' {
  interface Layout { length: number; chunks: { offset: number; buf: Uint8Array }[] }
  export function office(ext: string, o: { title: string; lines: string[]; rows?: (string | number)[][]; thumbnail?: Uint8Array | null; time: number; size: number }): Layout;
}
declare module '*/testing/generate/legacy.mjs' {
  export function cfb(streams: Record<string, Uint8Array | string>): Uint8Array;
  export function msg(o: { subject: string; from: string; email: string; to: string; cc?: string; body: string; html?: string; date: Date; files?: string[] }): Uint8Array;
  export function odf(type: 'text' | 'spreadsheet' | 'presentation', body: string, o?: { styles?: string; thumbnail?: Uint8Array }): Uint8Array;
}
