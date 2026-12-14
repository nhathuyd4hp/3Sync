export type SyncSpec = {
  mode: "copy" | "mirror";
  compare: "checksum" | "modtime" | "size";
  include: string[];
  exclude: string[];
  transfers: number;
};

export function filterArgs(spec: Pick<SyncSpec, "include" | "exclude">): string[] {
  const rules = [...spec.exclude.map((p) => `- ${p}`), ...spec.include.map((p) => `+ ${p}`)];
  if (spec.include.length) rules.push("- **");
  return rules.flatMap((r) => ["--filter", r]);
}

export function syncArgs(spec: SyncSpec, src: string, dst: string, opts: { dryRun: boolean; maxDelete?: number }): string[] {
  const args = [spec.mode === "mirror" ? "sync" : "copy", src, dst,
    "--use-json-log", "--log-level", "INFO", "--stats", "2s", "--stats-log-level", "NOTICE",
    "--transfers", String(spec.transfers), "--retries", "3", "--low-level-retries", "10"];
  if (spec.compare === "checksum") args.push("--checksum");
  if (spec.compare === "size") args.push("--size-only");
  args.push(...filterArgs(spec));
  if (opts.dryRun) args.push("--dry-run");
  if (spec.mode === "mirror" && opts.maxDelete !== undefined) args.push("--max-delete", String(opts.maxDelete));
  return args;
}
