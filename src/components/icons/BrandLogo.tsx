/* eslint-disable @next/next/no-img-element -- SVG tĩnh nhỏ, không cần tối ưu ảnh */
const FILES = {
  AWS: ["aws-s3", "Amazon S3"],
  Minio: ["minio", "MinIO"],
  Cloudflare: ["cloudflare", "Cloudflare R2"],
} as const;

export type Brand = keyof typeof FILES;
export const hasBrandLogo = (b: string): b is Brand => b in FILES;

/** Logo thương hiệu từ thesvg.org (MIT). */
export function BrandLogo({ brand, size = 16, decorative = true }: { brand: Brand; size?: number; decorative?: boolean }) {
  const [file, name] = FILES[brand];
  return <img src={`/brands/${file}.svg`} width={size} height={size} alt={decorative ? "" : name} className="inline-block shrink-0" />;
}
