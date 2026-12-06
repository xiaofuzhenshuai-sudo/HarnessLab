import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import path from "node:path";

export const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
export async function directory(dir: string) {
  const absolute = path.resolve(dir);
  const actual = await realpath(absolute);
  const equal = process.platform === "win32" ? actual.toLowerCase() === absolute.toLowerCase() : actual === absolute;
  if (!equal || !(await lstat(absolute)).isDirectory() || /[,\r\n]/.test(absolute)) throw Error("UNSAFE_DIRECTORY");
  return actual;
}
export function validName(name: string) {
  return typeof name === "string" && name.length <= 120 && !/^(?:\.|con\.|prn\.|aux\.|nul\.|(?:com|lpt)[0-9]\.)/i.test(name) &&
    !/[<>:"/\\|?*\u0000-\u001f]/.test(name) && !/[ .]$/.test(name) && name === name.normalize("NFC") && name.length > 0;
}
export async function files(dir: string, hashes = false) {
  const root = await directory(dir);
  const entries = await readdir(root);
  if (entries.length > 32) throw Error("FILE_COUNT_LIMIT");
  const list = [];
  for (const id of entries.sort()) {
    if (!validName(id)) throw Error("INVALID_FILE_ID");
    const file = path.join(root, id);
    const stat = await lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink > 1 || stat.size > 8*1024*1024)
      throw Error("UNSAFE_FILE");
    list.push({id, name:id, type:path.extname(id).slice(1).toLowerCase(), size:stat.size,
      ...(hashes ? {sha256:hash(await readFile(file))} : {})});
  }
  return list;
}

