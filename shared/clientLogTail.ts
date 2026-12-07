/**
 * Incremental line splitter for tailing Client.txt in chunks.
 *
 * Chunks may end in the middle of a line or in the middle of a multi-byte UTF-8 character
 * (Russian zone names). Both are carried over to the next chunk instead of being dropped
 * or decoded as U+FFFD, so a zone entry split across two reads is still recognised.
 */
export type LogLineBuffer = {
  /** Feed raw bytes; returns only the complete lines (without line terminators). */
  push(bytes: Uint8Array): string[];
  /** Drops any carried-over partial line (call after the file was truncated or replaced). */
  reset(): void;
};

export function createLogLineBuffer(): LogLineBuffer {
  let decoder = new TextDecoder('utf-8');
  let partial = '';
  return {
    push(bytes) {
      const text = partial + decoder.decode(bytes, {stream: true});
      const end = text.lastIndexOf('\n');
      if (end < 0) {
        partial = text;
        return [];
      }
      partial = text.slice(end + 1);
      return text.slice(0, end).split('\n').map(line => line.endsWith('\r') ? line.slice(0, -1) : line);
    },
    reset() {
      decoder = new TextDecoder('utf-8');
      partial = '';
    },
  };
}
