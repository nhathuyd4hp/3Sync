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

const NAME: Record<string, string> = { AWS: "AWS S3", Minio: "MinIO", Cloudflare: "Cloudflare R2", Other: "S3-compatible" };

/** Chỉ logo (dùng trong bảng, cạnh đường dẫn); tên nhà cung cấp ở tooltip và cho trình đọc màn hình. */
export function ProviderLogo({ provider }: { provider: string }) {
  const name = NAME[provider] ?? provider;
  return (
    <span title={name} className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-white shadow-[inset_0_0_0_1px_rgb(16_24_40/0.08)]">
      {hasBrandLogo(provider) ? <BrandLogo brand={provider} size={12} /> : <Icon name="server" size={12} />}
      <span className="sr-only">{name}</span>
    </span>
  );
}

export const s3Url = (bucket: string, prefix: string) => `s3://${bucket}/${prefix ? prefix + "/" : ""}`;
