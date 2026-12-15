// image(path, { on }): a picture anywhere on a connected machine, by its
// absolute path. The phone asks the machine for the file's cksum and copies
// the bytes once per cksum into the cache, so a changed file draws its new
// content and an unchanged one costs one small call.
import { Directory, File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { fleet } from "../../fleet-store";
import { utf8Decode } from "../../hc/bytes";
import { machineTarget } from "../../mods/host";

const dir = new Directory(Paths.cache, "remote-images");

export type RemoteImageError = { missing: boolean; message: string };

const loading = new Map<string, Promise<string | null>>();

// The cached copy's uri, or null when the file isn't there.
async function load(machine: string, path: string): Promise<string | null> {
  const target = machineTarget(machine);
  const sum = await fleet.exec(target, ["cksum", path]);
  if (sum.code !== 0) {
    if (/No such file/i.test(sum.stderr)) return null;
    throw new Error(sum.stderr.trim() || `cksum failed on ${path}`);
  }
  const [crc, size] = sum.stdout.trim().split(/\s+/);
  const ext = path.match(/\.([A-Za-z0-9]+)$/)?.[1]?.toLowerCase() ?? "img";
  const file = new File(dir, `${machine.replace(/[^\w.-]/g, "_")}-${crc}-${size}.${ext}`);
  if (!file.exists) {
    const r = await fleet.execBytes(target, ["cat", path]);
    if (r.code !== 0) throw new Error(utf8Decode(r.stderr).trim() || `cannot read ${path}`);
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    file.write(r.stdout);
  }
  return file.uri;
}

function loadOnce(machine: string, path: string) {
  const key = `${machine}\n${path}`;
  let p = loading.get(key);
  if (!p) {
    p = load(machine, path).finally(() => loading.delete(key));
    loading.set(key, p);
  }
  return p;
}

export function RemoteImage({ machine, path, style, onError }: { machine: string; path: string; style?: any; onError?: (e: RemoteImageError) => void }) {
  const [uri, setUri] = useState<string | null>(null);
  const report = useRef(onError);
  report.current = onError;
  useEffect(() => {
    let live = true;
    setUri(null);
    loadOnce(machine, path).then(
      (u) => {
        if (!live) return;
        if (u) setUri(u);
        else report.current?.({ missing: true, message: `No longer at ${path}` });
      },
      (e) => live && report.current?.({ missing: false, message: String(e?.message ?? e) }),
    );
    return () => {
      live = false;
    };
  }, [machine, path]);
  if (!uri) return null;
  return <Image source={{ uri }} style={style} contentFit="contain" />;
}
