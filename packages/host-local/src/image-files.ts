/**
 * Reading pictures a beat names by file: address, from this computer.
 *
 * The model chooses the path, and this server runs as the person, so
 * it could name any file they can read. Only a picture is ever read:
 * a regular file, no larger than a picture may be, whose first bytes
 * begin a PNG, JPEG, GIF or WebP; anything else is refused after those
 * first bytes, and no error says what the file holds. The session then
 * checks the bytes themselves, as it checks every picture (core's
 * images.ts). The server reads the file, never the engine, whose
 * sandbox is unchanged.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ImageFileReader } from "@vizmode/core";
import {
  MAX_IMAGE_BYTES,
  SIGNATURE_BYTES,
  imageSignature,
} from "@vizmode/core";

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

/** Reads pictures from absolute file: addresses on this computer. */
export class FileImages implements ImageFileReader {
  async read(
    url: string,
  ): Promise<{ readonly bytes: Uint8Array; readonly path: string }> {
    let file: string;
    try {
      file = fileURLToPath(url);
    } catch {
      throw new Error(
        "it is not a file address this computer reads; give the file's absolute path, as file:///Users/ada/rex.jpg",
      );
    }
    if (!path.isAbsolute(file)) {
      throw new Error(
        "it is not a whole file address; give the file's absolute path, as file:///Users/ada/rex.jpg",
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
      throw new Error("it is a folder, not a picture");
    }
    if (!stat.isFile()) {
      throw new Error("it is not a file of its own, so not a picture");
    }
    if (stat.size > MAX_IMAGE_BYTES) {
      throw new Error(
        `it is ${mb(stat.size)}, more than the ${mb(MAX_IMAGE_BYTES)} a picture may be; make it smaller`,
      );
    }
    let handle: fs.FileHandle;
    try {
      handle = await fs.open(file, "r");
    } catch (err) {
      throw unreadable(err);
    }
    try {
      const head = new Uint8Array(SIGNATURE_BYTES);
      const { bytesRead } = await handle.read(head, 0, SIGNATURE_BYTES, 0);
      if (!imageSignature(head.subarray(0, bytesRead))) {
        throw new Error("it is not a PNG, JPEG, GIF or WebP");
      }
      // Read to its end, but never past a picture's most, whatever it
      // grew to since it was asked.
      const buffer = new Uint8Array(MAX_IMAGE_BYTES + 1);
      let total = 0;
      while (true) {
        const { bytesRead: n } = await handle.read(
          buffer,
          total,
          buffer.length - total,
          total,
        );
        if (n === 0) {
          break;
        }
        total += n;
        if (total > MAX_IMAGE_BYTES) {
          throw new Error(
            `it is more than the ${mb(MAX_IMAGE_BYTES)} a picture may be; make it smaller`,
          );
        }
      }
      return { bytes: buffer.slice(0, total), path: file };
    } finally {
      await handle.close();
    }
  }
}

function mb(n: number): string {
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
