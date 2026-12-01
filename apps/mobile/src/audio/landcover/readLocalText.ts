/**
 * Read a local content-addressed asset as UTF-8 text.
 * Prefer expo-file-system over fetch(file://…) — unreliable on Android release.
 */
import * as FileSystem from "expo-file-system/legacy";

export async function readLocalTextFile(uri: string): Promise<string> {
  return FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.UTF8,
  });
}
