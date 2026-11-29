import Link from "next/link";
import { Container } from "@/components/ui";

export default function NotFound() {
  return (
    <Container className="py-24 text-center">
      <p className="font-display text-[clamp(72px,14vw,140px)] leading-none text-red-ink">404</p>
      <p className="mt-3 font-label text-xl font-semibold">FUORIGIOCO · 페이지를 찾을 수 없어요</p>
      <Link href="/" className="mt-8 inline-block rounded bg-red px-5 py-2.5 font-label text-lg font-semibold text-white hover:bg-red/90">오늘 화면으로</Link>
    </Container>
  );
}
