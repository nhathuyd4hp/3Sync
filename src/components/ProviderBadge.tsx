import { BrandLogo, hasBrandLogo } from "./icons/BrandLogo";
import { Icon } from "./icons/Icon";

const LABEL: Record<string, string> = { AWS: "S3", Minio: "MinIO", Cloudflare: "R2", Other: "S3" };

export function ProviderBadge({ provider }: { provider: string }) {
  return (
    <b className="inline-flex items-center gap-1 rounded bg-[#F2F4F7] px-1.5 py-px font-sans text-[11px] text-ink-2">
      {hasBrandLogo(provider) ? <BrandLogo brand={provider} size={12} /> : <Icon name="server" size={12} />}
      {LABEL[provider] ?? provider}
    </b>
  );
}

export const s3Url = (bucket: string, prefix: string) => `s3://${bucket}/${prefix ? prefix + "/" : ""}`;
