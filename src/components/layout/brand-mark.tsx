export function BrandMark({ size = 27 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M16 2.5 28 9.3 16 16 4 9.3 16 2.5Z" fill="#30BFFF" />
    <path d="M4 11.8 14.6 17.8v11.7L4 23.3V11.8Z" fill="#198CEB" />
    <path d="m28 11.8-10.6 6v11.7L28 23.3V11.8Z" fill="#0870D1" />
  </svg>;
}
