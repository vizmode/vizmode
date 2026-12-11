/**
 * Pictures from a file on this computer, from data in a beat, and from
 * scene_picture: read or decoded, checked as every picture is, stored
 * under a name the beat then gives, and refused in words that never
 * say what a file holds. The same session without files, as the hosted
 * service has it, refuses a file: address and says what works there.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { suite, test } from "node:test";
import { Resvg } from "@resvg/resvg-js";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import type { Host, Sessions } from "@vizmode/core";
import {
  MAX_ARGUMENTS,
  MAX_IMAGE_BYTES,
  MAX_PICTURE_ARGUMENTS,
  Session,
  boundArguments,
  registerTools,
  storyBundle,
} from "@vizmode/core";
import { FileImages } from "../src/image-files.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-pictures-");
const files = await tempDir("vizmode-picture-files-");
let counter = 0;

async function session(extra: Partial<Host> = {}): Promise<Session> {
  const id = `p${++counter}`;
  return Session.open(id, {
    // In this process: nothing here runs a component of the beat's own.
    ...localHost({ session: id, shaper, tts: null, root, inProcess: true }),
    ...extra,
  });
}

/** The same session's host as the hosted service has it: no files. */
async function hosted(extra: Partial<Host> = {}): Promise<Session> {
  const s = await session(extra);
  const { imageFiles: _, ...rest } = s.host;
  return Session.open(`h${++counter}`, rest);
}

/** A real PNG, `w` by `h`, of one color, drawn by resvg. */
function picture(w: number, h: number, fill: string): Uint8Array {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${fill}"/></svg>`;
  return new Uint8Array(new Resvg(svg).render().asPng());
}

const RED = picture(40, 20, "#ff0000");
const BLUE = picture(30, 30, "#0000ff");

/** A PNG's header, as large as it says, and `pad` bytes after it. */
function pngOf(pad: number): Uint8Array {
  const b = new Uint8Array(33 + pad);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  b.set([0x49, 0x48, 0x44, 0x52], 12);
  new DataView(b.buffer).setUint32(16, 64);
  new DataView(b.buffer).setUint32(20, 48);
  return b;
}

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const dataUrl = (bytes: Uint8Array, type = "image/png") =>
  `data:${type};base64,${b64(bytes)}`;

async function file(name: string, bytes: Uint8Array | string): Promise<string> {
  const at = path.join(files, name);
  await fs.writeFile(at, bytes);
  return at;
}

function errorsOf(r: Awaited<ReturnType<Session["submit"]>>): string {
  assert.equal(r.ok, false, "expected the beat to be rejected");
  return r.ok ? "" : r.errors.join("\n");
}

const showing = (...srcs: string[]) => ({
  script: [
    { say: "A picture." },
    ...srcs.map((src, i) => ({
      add: { id: `pic${i}`, use: "Image", props: { src, height: 2 } },
    })),
  ],
});

/** A later beat that shows another picture where the first was. */
const setting = (src: string) => ({
  script: [{ say: "Another." }, { set: "pic0", props: { src } }],
});

/** The src each committed beat's steps give, in order. */
function srcs(s: Session): string[] {
  return JSON.stringify(s.record.beats.map((b) => b.beat))
    .match(/"src":"[^"]*"/g)!
    .map((m) => m.slice(7, -1));
}

void suite("pictures from files on this computer", () => {
  void test("a file: address is read, stored under the file's name, and the beat names it so", async () => {
    const at = await file("Rex Photo.png", RED);
    const url = pathToFileURL(at).href;
    const s = await session();
    const r = await s.submit(showing(url));
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(r.notes, [
      `the picture ${url} is stored as "rex-photo", and the beat names it so`,
    ]);
    const entry = s.record.images?.["rex-photo"];
    assert.equal(entry?.from, at, "from records the path");
    assert.equal(entry?.width, 40);
    assert.deepEqual(srcs(s), ["rex-photo"]);
    // The story keeps no path in its beats, nor in its public form.
    const bundle = await storyBundle(s);
    assert.ok(!JSON.stringify(bundle).includes(files));
    assert.deepEqual(Object.keys(bundle.images ?? {}), [entry.key]);

    // The same file again is the same picture; changed, it is another,
    // and the first beat keeps showing what it showed.
    const again = await s.submit(setting(url));
    assert.ok(again.ok);
    assert.deepEqual(Object.keys(s.record.images ?? {}), ["rex-photo"]);
    await fs.writeFile(at, BLUE);
    const changed = await s.submit(setting(url));
    assert.ok(changed.ok);
    assert.deepEqual(Object.keys(s.record.images ?? {}).sort(), [
      "rex-photo",
      "rex-photo-2",
    ]);
    assert.equal(s.record.images?.["rex-photo"]?.key, entry.key);
    assert.deepEqual(srcs(s), ["rex-photo", "rex-photo", "rex-photo-2"]);
  });

  void test("a draft takes the file in as a commit does", async () => {
    const url = pathToFileURL(await file("checked.png", RED)).href;
    const s = await session();
    const c = await s.draft({ ...showing(url), draft: true });
    assert.ok(c.ok, c.ok ? "" : c.errors.join("\n"));
    assert.ok(
      (c.notes ?? []).includes(
        `the picture ${url} is stored as "checked", and the beat names it so`,
      ),
    );
    const r = await s.submit({ commit: c.draft!.id });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(srcs(s), ["checked"]);
  });

  void test("a file that is not a picture is refused, and nothing of it is said", async () => {
    const secret = "TOP-SECRET-1234 do not show";
    const s = await session();
    const cases = [
      await file("notes.txt", secret),
      await file("disguised.png", secret),
      await file(
        "drawing.svg",
        `<svg xmlns="http://www.w3.org/2000/svg"><text>${secret}</text></svg>`,
      ),
      await file("page.html", `<!doctype html><p>${secret}`),
    ];
    for (const at of cases) {
      const url = pathToFileURL(at).href;
      const text = errorsOf(await s.submit(showing(url)));
      assert.ok(
        text.startsWith(
          `the picture ${url} could not be used: it is not a PNG, JPEG, GIF or WebP. What works here: `,
        ),
        text,
      );
      assert.doesNotMatch(text, /SECRET|<svg|doctype/);
    }
    assert.equal(s.record.images, undefined);
    assert.equal(s.record.beats.length, 0);
  });

  void test("only the first bytes of a file that is no picture are read", async () => {
    const at = await file(
      "large.bin",
      new Uint8Array(4 * 1024 * 1024).fill(65),
    );
    // Counts what is read through each handle the reader opens.
    const reads: number[] = [];
    const open = fs.open;
    const counting = async (...args: Parameters<typeof fs.open>) => {
      const h = await open(...args);
      const read = h.read.bind(h) as (
        ...a: unknown[]
      ) => Promise<{ bytesRead: number }>;
      (h as { read: unknown }).read = async (...a: unknown[]) => {
        const r = await read(...a);
        reads.push(r.bytesRead);
        return r;
      };
      return h;
    };
    (fs as { open: unknown }).open = counting;
    try {
      await assert.rejects(new FileImages().read(pathToFileURL(at).href), {
        message: "it is not a PNG, JPEG, GIF or WebP",
      });
    } finally {
      (fs as { open: unknown }).open = open;
    }
    assert.deepEqual(reads, [12]);
  });

  void test("a missing file, a folder, a relative address and one too large are refused in words", async () => {
    const s = await session();
    const big = await file("big.png", pngOf(MAX_IMAGE_BYTES));
    const lines: [string, string][] = [
      [
        pathToFileURL(path.join(files, "nowhere.png")).href,
        "there is no file there",
      ],
      [pathToFileURL(files).href, "it is a folder, not a picture"],
      [
        "file:rex.png",
        "it is not a whole file address; give the file's absolute path, as file:///Users/ada/rex.jpg",
      ],
      [
        "file://rex.png",
        "it is not a whole file address; give the file's absolute path, as file:///Users/ada/rex.jpg",
      ],
      [
        pathToFileURL(big).href,
        "it is 8.0 MB, more than the 8.0 MB a picture may be; make it smaller",
      ],
    ];
    for (const [url, why] of lines) {
      const text = errorsOf(await s.submit(showing(url)));
      assert.ok(
        text.startsWith(
          `the picture ${url} could not be used: ${why}. What works here: `,
        ),
        `${url}: ${text}`,
      );
    }
  });

  void test("on a host without files, a file: address is refused, and what works is said", async () => {
    const at = await file("elsewhere.png", RED);
    const s = await hosted();
    const url = pathToFileURL(at).href;
    assert.equal(
      errorsOf(await s.submit(showing(url))),
      `the picture ${url} cannot be used: this server can't read your computer; give the picture's https address, or its data with scene_picture`,
    );
    assert.equal(s.record.images, undefined);
  });
});

void suite("pictures given as data", () => {
  for (const where of ["local", "hosted"] as const) {
    void test(`a data: URL is decoded, stored by its digest, and the beat names it so (${where})`, async () => {
      const s = where === "local" ? await session() : await hosted();
      const r = await s.submit(showing(dataUrl(RED)));
      assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
      const [name] = Object.keys(s.record.images ?? {});
      assert.match(name!, /^picture-[0-9a-f]{10}$/);
      assert.equal(s.record.images?.[name!]?.from, "data");
      assert.deepEqual(r.notes, [
        `the picture given as data:image/png is stored as "${name}", and the beat names it so`,
      ]);
      // The beat keeps the name, not the data.
      assert.deepEqual(srcs(s), [name]);
      assert.ok(
        !JSON.stringify(s.record.beats).includes(b64(RED).slice(0, 40)),
      );
      // The same data again is the same picture.
      assert.ok((await s.submit(setting(dataUrl(RED)))).ok);
      assert.deepEqual(Object.keys(s.record.images ?? {}), [name]);
    });
  }

  void test("data that is not a picture is refused without being said back", async () => {
    const s = await session();
    const lines: [string, string][] = [
      [
        `data:text/plain;base64,${b64(new TextEncoder().encode("SECRETWORDS"))}`,
        'the picture given as data:text/plain could not be used: its type is "text/plain"; a picture is image/png, image/jpeg, image/gif or image/webp',
      ],
      [
        `data:image/png;base64,${b64(new TextEncoder().encode("SECRETWORDS"))}`,
        "the picture given as data:image/png could not be used: it is not a PNG, JPEG, GIF or WebP",
      ],
      [
        "data:image/png,SECRETWORDS",
        "the picture given as data:image/png could not be used: a picture's data: URL is data:image/png;base64, then its bytes in base64 (or image/jpeg, image/gif or image/webp)",
      ],
      [
        "data:image/png;base64,SECRET*WORDS",
        "the picture given as data:image/png could not be used: its data is not base64",
      ],
    ];
    for (const [src, line] of lines) {
      const text = errorsOf(await s.submit(showing(src)));
      assert.ok(text.startsWith(`${line}. What works here: `), text);
      assert.doesNotMatch(text, /SECRET|U0VDUkVU/);
    }
  });

  void test("a picture given as data is admitted first where pictures are metered", async () => {
    let asked = 0;
    const s = await hosted({
      admitPicture: () => {
        asked++;
        return Promise.resolve(
          asked > 1
            ? "600 pictures were added from outside VizMode in the last hour"
            : null,
        );
      },
    });
    assert.ok((await s.submit(showing(dataUrl(RED)))).ok);
    // Held already: nothing asked.
    assert.ok((await s.submit(setting(dataUrl(RED)))).ok);
    assert.equal(asked, 1);
    assert.match(
      errorsOf(await s.submit(setting(dataUrl(BLUE)))),
      /^the picture given as data:image\/png could not be used: 600 pictures were added from outside VizMode in the last hour\. What works here: /,
    );
    assert.equal(asked, 2);
  });
});

void suite("scene_picture", () => {
  /** scene_* over MCP, in this process, bounded as both hosts bound them. */
  async function connect(s: Session): Promise<Client> {
    const server = new McpServer({ name: "vizmode", version: "0" });
    boundArguments(server);
    const sessions: Sessions = {
      current: s,
      open: () => Promise.resolve(null),
      start: () => Promise.reject(new Error("no new stories here")),
    };
    registerTools(server, sessions, {
      viewerUrl: (id) => `http://localhost/s/${id}`,
    });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: "test", version: "0" });
    await client.connect(b);
    return client;
  }

  async function call(
    client: Client,
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ text: string; isError: boolean }> {
    const r = (await client.callTool({ name, arguments: args })) as {
      content: { type: string; text?: string }[];
      isError?: boolean;
    };
    return {
      text: r.content.map((c) => c.text ?? "").join("\n"),
      isError: r.isError === true,
    };
  }

  void test("takes an image another tool returned, as it is, and a data: URL", async () => {
    const s = await session();
    const client = await connect(s);
    // As another tool's result carries it, annotations and all.
    const content = {
      type: "image",
      data: b64(RED),
      mimeType: "image/png",
      annotations: { audience: ["user"] },
    };
    const r = await call(client, "scene_picture", {
      name: "rex",
      image: content,
    });
    assert.equal(r.isError, false, r.text);
    assert.equal(
      r.text,
      `session: ${s.record.id}\nok: stored "rex" (40 by 20 pixels, PNG, 1 KB). Show it with {"use": "Image", "props": {"src": "rex"}}.`,
    );
    assert.equal(s.record.images?.["rex"]?.from, "data");
    const u = await call(client, "scene_picture", {
      name: "blue",
      image: dataUrl(BLUE),
    });
    assert.equal(u.isError, false, u.text);
    const beat = await call(client, "scene_beat", showing("rex", "blue"));
    assert.equal(beat.isError, false, beat.text);
    assert.match(
      beat.text,
      /^pictures \(Image "src"\): rex \(40×20\) · blue \(30×30\)$/m,
    );
    // The same picture under its name again changes nothing.
    const same = await call(client, "scene_picture", {
      name: "rex",
      image: content,
    });
    assert.match(
      same.text,
      /ok: the story holds this picture as "rex" already/,
    );
  });

  void test("a name a committed beat shows keeps its picture; one no beat shows takes the new one", async () => {
    const s = await session();
    const client = await connect(s);
    await call(client, "scene_picture", { name: "rex", image: dataUrl(RED) });
    await call(client, "scene_picture", { name: "spare", image: dataUrl(RED) });
    assert.equal(
      (await call(client, "scene_beat", showing("rex"))).isError,
      false,
    );
    const key = s.record.images?.["rex"]?.key;
    const refused = await call(client, "scene_picture", {
      name: "rex",
      image: dataUrl(BLUE),
    });
    assert.equal(refused.isError, true);
    assert.equal(
      refused.text,
      'error: name: b1 shows the picture "rex", so the name keeps that picture; give this one another name',
    );
    assert.equal(s.record.images?.["rex"]?.key, key);
    const replaced = await call(client, "scene_picture", {
      name: "spare",
      image: dataUrl(BLUE),
    });
    assert.equal(replaced.isError, false, replaced.text);
    assert.match(
      replaced.text,
      /ok: "spare" now holds this picture \(30 by 30 pixels/,
    );
  });

  void test("what is no picture, or no name, is refused in words", async () => {
    const s = await session();
    const client = await connect(s);
    const cases: [Record<string, unknown>, string][] = [
      [
        { name: "two words", image: dataUrl(RED) },
        'error: name: "two words" cannot name a picture: use a word or two joined by dashes, such as "my-dog": letters, digits, dashes, dots and underscores, up to 64 characters',
      ],
      [
        { name: "https://x.org/a.png", image: dataUrl(RED) },
        'error: name: "https://x.org/a.png" cannot name a picture',
      ],
      [
        {
          name: "notes",
          image: {
            type: "image",
            data: b64(new TextEncoder().encode("SECRET")),
            mimeType: "image/png",
          },
        },
        "error: image: it is not a PNG, JPEG, GIF or WebP",
      ],
      [
        {
          name: "notes",
          image: { type: "image", data: b64(RED), mimeType: "text/plain" },
        },
        'error: image: its type is "text/plain"; a picture is image/png, image/jpeg, image/gif or image/webp',
      ],
      [
        { name: "notes", image: "https://example.com/rex.png" },
        'error: image: a string is a data: URL, data:image/png;base64,…; an address goes straight in an Image\'s "src"',
      ],
    ];
    for (const [args, start] of cases) {
      const r = await call(client, "scene_picture", args);
      assert.equal(r.isError, true, r.text);
      assert.ok(r.text.startsWith(start), r.text);
      assert.doesNotMatch(r.text, /SECRET|U0VDUkVU/);
    }
    assert.equal(s.record.images, undefined);
  });

  void test("scene_picture alone carries a picture's whole data; every other tool keeps its cap", async () => {
    const s = await session();
    const client = await connect(s);
    // Past what any other call may carry, and well within a picture.
    const large = pngOf(400 * 1024);
    assert.ok(b64(large).length > MAX_ARGUMENTS);
    const stored = await call(client, "scene_picture", {
      name: "large",
      image: { type: "image", data: b64(large), mimeType: "image/png" },
    });
    assert.equal(stored.isError, false, stored.text);
    // The same data in a beat is past the beat's cap, and told where it goes.
    const inBeat = await call(client, "scene_beat", {
      ...showing(dataUrl(large)),
      draft: true,
    });
    assert.equal(inBeat.isError, true);
    assert.match(
      inBeat.text,
      /^scene_beat: this call's arguments are 5\d\d KB, past the 256 KB one call may carry, so nothing was done\. A picture's data goes in with scene_picture, which takes one up to 8 MB under a name; then give that name as the Image's "src"\.$/,
    );
    // A picture of the most a picture may be fits; past the tool's own cap does not.
    const most = pngOf(MAX_IMAGE_BYTES - 33);
    const full = await call(client, "scene_picture", {
      name: "full",
      image: dataUrl(most),
    });
    assert.equal(full.isError, false, full.text);
    const over = await call(client, "scene_picture", {
      name: "over",
      image: "data:image/png;base64," + "A".repeat(MAX_PICTURE_ARGUMENTS),
    });
    assert.equal(over.isError, true);
    assert.match(
      over.text,
      /^scene_picture: this call's arguments are 1\d\.\d MB, past the 10\.9 MB one call may carry, so nothing was done\. A picture may be at most 8 MB: make it smaller\.$/,
    );
    assert.deepEqual(Object.keys(s.record.images ?? {}).sort(), [
      "full",
      "large",
    ]);
  });

  void test("the guide and the Image description say what works on the host the model is on", async () => {
    const figures = async (s: Session) =>
      call(await connect(s), "scene_guide", { topic: "figures/things" });
    const local = (await figures(await session())).text;
    const there = (await figures(await hosted())).text;
    for (const text of [local, there]) {
      assert.match(text, /^- The picture's https address, fetched/m);
      assert.match(text, /^- A data: URL, "data:image\/png;base64,…"/m);
      assert.match(
        text,
        /In code mode, pass a tool's image result straight in/,
      );
    }
    assert.match(
      local,
      /^- Its file on this computer, by its absolute file: address, "file:\/\/\/Users\/ada\/rex\.jpg"/m,
    );
    assert.match(local, /^- A name scene_picture, or vizmode image rex\.jpg/m);
    assert.match(
      local,
      /Image\(.*src: a PNG, JPEG, GIF or WebP by its https address \(one that opens without signing in\), by its file's absolute file:\/\/\/ address on this computer/,
    );
    assert.doesNotMatch(there, /file:|vizmode image/);
    assert.match(
      there,
      /Image\(.*src: a PNG, JPEG, GIF or WebP by its https address \(one that opens without signing in\), as a data: URL if it is small, or by the name scene_picture stored it under\./,
    );
  });

  void test("each new picture is admitted where pictures are metered", async () => {
    let asked = 0;
    const s = await hosted({
      admitPicture: () => {
        asked++;
        return Promise.resolve(
          asked > 1
            ? "600 pictures were added from outside VizMode in the last hour, VizMode's limit, so this one was not taken"
            : null,
        );
      },
    });
    const client = await connect(s);
    assert.equal(
      (await call(client, "scene_picture", { name: "a", image: dataUrl(RED) }))
        .isError,
      false,
    );
    // Refused before it is admitted: costs nothing.
    await call(client, "scene_picture", {
      name: "b",
      image: "data:image/png;base64,AAAA",
    });
    assert.equal(asked, 1);
    const r = await call(client, "scene_picture", {
      name: "b",
      image: dataUrl(BLUE),
    });
    assert.equal(r.isError, true);
    assert.match(
      r.text,
      /^error: 600 pictures were added from outside VizMode in the last hour/,
    );
    assert.equal(s.record.images?.["b"], undefined);
  });
});
