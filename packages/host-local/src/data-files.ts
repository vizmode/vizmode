/**
 * Reading a story's data from this computer: a beat's `"data":
 * {"coasts": {"file": "/abs/coasts.json"}}`, so the data's bytes never
 * pass through the model (#200).
 *
 * As with pictures (image-files.ts), the model chooses the path and
 * this server runs as the person, so only data is ever read: a regular
 * file no larger than data may be, read as text, and no error says
 * what the file holds. The session checks that the text is JSON, as it
 * checks all data (core's data.ts), and says only where it breaks.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DataFileReader } from "@vizmode/core";
import { MAX_DATA_BYTES, sizeLabel } from "@vizmode/core";

/** Why a file could not be opened, in words for Claude. */
function unreadable(err: unknown): Error {
  const code = (err as NodeJS.ErrnoException).code;
  switch (code) {
    case "ENOENT":
    case "ENOTDIR":
      return new Error("there is no file there");
    case "EACCES":
    case "EPERM":
      return new Error("this computer does not let the server read it");
    default:
      return new Error(`it could not be read (${code ?? "unknown error"})`);
  }
}

/** Reads data from files on this computer, by absolute path or file:/// address. */
export class FileData implements DataFileReader {
  async read(
    given: string,
  ): Promise<{ readonly text: string; readonly path: string }> {
    let file = given;
    if (/^file:/i.test(given)) {
      try {
        file = fileURLToPath(given);
      } catch {
        throw new Error(
          'it is not a path this computer reads; give the file\'s absolute path, as {"file": "/Users/ada/coasts.json"}',
        );
      }
    }
    if (!path.isAbsolute(file)) {
      throw new Error(
        'it is not a whole path; give the file\'s absolute path, as {"file": "/Users/ada/coasts.json"}',
      );
    }
    // Asked of the path before it is opened, since opening a pipe or a
    // device would wait on it.
    let stat;
    try {
      stat = await fs.stat(file);
    } catch (err) {
      throw unreadable(err);
    }
    if (stat.isDirectory()) {
      throw new Error("it is a folder, not a file of JSON");
    }
    if (!stat.isFile()) {
      throw new Error("it is not a file of its own");
    }
    const big = (size: string) =>
      new Error(
        `it is ${size}, past the ${sizeLabel(MAX_DATA_BYTES)} data may be (as a picture may be); send less of it`,
      );
    if (stat.size > MAX_DATA_BYTES) {
      throw big(sizeLabel(stat.size));
    }
    let handle: fs.FileHandle;
    try {
      handle = await fs.open(file, "r");
    } catch (err) {
      throw unreadable(err);
    }
    try {
      // Read to its end, but never past data's most, whatever it grew
      // to since it was asked.
      const buffer = new Uint8Array(MAX_DATA_BYTES + 1);
      let total = 0;
      while (true) {
        const { bytesRead } = await handle.read(
          buffer,
          total,
          buffer.length - total,
          total,
        );
        if (bytesRead === 0) {
          break;
        }
        total += bytesRead;
        if (total > MAX_DATA_BYTES) {
          throw big("larger now");
        }
      }
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(
          buffer.subarray(0, total),
        );
      } catch {
        throw new Error("it is not text in UTF-8, so not JSON");
      }
      return { text, path: file };
    } finally {
      await handle.close();
    }
  }
}
