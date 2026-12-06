/** Assembles a local host for one session. */

import type {
  Host,
  TTSProvider,
  ViewerChannel,
  ViewerMessage,
} from "@vizmode/core";
import { DEFAULT_MODEL, DEFAULT_VOICE, ElevenLabs } from "@vizmode/core";
import type { Shaper } from "@vizmode/scene";
import { viewerBuild } from "./build.ts";
import { EsbuildCompiler } from "./compiler.ts";
import { VmLoader } from "./loader.ts";
import { ResvgRasterizer } from "./rasterizer.ts";
import { FileFeedback, FilePrefs, FileStore } from "./store.ts";

/** A channel with no viewers, for the CLI and tests. */
export class NullChannel implements ViewerChannel {
  readonly sent: ViewerMessage[] = [];
  broadcast(message: ViewerMessage): void {
    this.sent.push(message);
  }
  viewers(): number {
    return 0;
  }
}

/** ElevenLabs when a key is configured, else no speech (captions only). */
export function ttsFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): TTSProvider | null {
  const apiKey = env.ELEVENLABS_API_KEY;
  if (apiKey === undefined || apiKey === "" || env.VIZMODE_TTS === "off") {
    return null;
  }
  return new ElevenLabs({
    apiKey,
    voice: env.VIZMODE_VOICE ?? DEFAULT_VOICE,
    model: env.VIZMODE_MODEL ?? DEFAULT_MODEL,
  });
}

export interface LocalHostOptions {
  readonly session: string;
  readonly shaper: Shaper;
  readonly channel?: ViewerChannel;
  readonly tts?: TTSProvider | null;
  readonly root?: string;
  readonly openViewer?: () => Promise<void>;
  readonly log?: (line: string) => void;
}

export function localHost(o: LocalHostOptions): Host {
  return {
    store: new FileStore(o.session, o.root),
    prefs: new FilePrefs(o.root),
    feedback: new FileFeedback(o.root),
    channel: o.channel ?? new NullChannel(),
    compiler: new EsbuildCompiler(),
    loader: new VmLoader(),
    rasterizer: new ResvgRasterizer(),
    shaper: o.shaper,
    tts: o.tts === undefined ? ttsFromEnv() : o.tts,
    ...(o.openViewer === undefined ? {} : { openViewer: o.openViewer }),
    ...(o.log === undefined ? {} : { log: o.log }),
    viewerBuild,
  };
}
