/**
 * The fonts of the scripts text draws beyond the faces every player
 * carries (scene's SCRIPT_FONTS), whole, by file name, as the engine
 * and exporter isolates take them: modules the Worker Loader hands
 * them (isolates.ts's fontModules), since an isolate has no network
 * and no file system. Bundled into an isolate, each import stays a
 * module of its own.
 */

import arabic from "./fonts/NotoSansArabic-Regular.ttf";
import bengali from "./fonts/NotoSansBengali-Regular.ttf";
import cjk from "./fonts/NotoSansCJK-Regular.otf";
import cuneiform from "./fonts/NotoSansCuneiform-Regular.ttf";
import devanagari from "./fonts/NotoSansDevanagari-Regular.ttf";
import hieroglyphs from "./fonts/NotoSansEgyptianHieroglyphs-Regular.ttf";
import gujarati from "./fonts/NotoSansGujarati-Regular.ttf";
import gurmukhi from "./fonts/NotoSansGurmukhi-Regular.ttf";
import hebrew from "./fonts/NotoSansHebrew-Regular.ttf";
import kannada from "./fonts/NotoSansKannada-Regular.ttf";
import malayalam from "./fonts/NotoSansMalayalam-Regular.ttf";
import oriya from "./fonts/NotoSansOriya-Regular.ttf";
import phoenician from "./fonts/NotoSansPhoenician-Regular.ttf";
import notoSans from "./fonts/NotoSans-Regular.ttf";
import tamil from "./fonts/NotoSansTamil-Regular.ttf";
import telugu from "./fonts/NotoSansTelugu-Regular.ttf";

export const SCRIPT_FONT_FILES: Readonly<Record<string, ArrayBuffer>> = {
  "NotoSans-Regular.ttf": notoSans,
  "NotoSansArabic-Regular.ttf": arabic,
  "NotoSansBengali-Regular.ttf": bengali,
  "NotoSansCJK-Regular.otf": cjk,
  "NotoSansCuneiform-Regular.ttf": cuneiform,
  "NotoSansDevanagari-Regular.ttf": devanagari,
  "NotoSansEgyptianHieroglyphs-Regular.ttf": hieroglyphs,
  "NotoSansGujarati-Regular.ttf": gujarati,
  "NotoSansGurmukhi-Regular.ttf": gurmukhi,
  "NotoSansHebrew-Regular.ttf": hebrew,
  "NotoSansKannada-Regular.ttf": kannada,
  "NotoSansMalayalam-Regular.ttf": malayalam,
  "NotoSansOriya-Regular.ttf": oriya,
  "NotoSansPhoenician-Regular.ttf": phoenician,
  "NotoSansTamil-Regular.ttf": tamil,
  "NotoSansTelugu-Regular.ttf": telugu,
};
