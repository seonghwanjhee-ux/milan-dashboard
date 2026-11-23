import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-20 text-center">
      <p className="text-4xl font-bold">404</p>
      <p className="mt-2 text-sm text-muted">페이지를 찾을 수 없습니다.</p>
      <Link href="/" className="mt-6 inline-block rounded-md bg-black px-4 py-2 text-sm text-white">대시보드로</Link>
    </div>
  );
}
