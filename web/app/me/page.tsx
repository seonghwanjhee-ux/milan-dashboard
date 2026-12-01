import type { Metadata } from "next";
import { Suspense } from "react";
import { MyPage } from "@/components/auth/pages";
import { Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "내 정보", robots: { index: false } };

export default function Page() {
  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <SectionLabel title="IL MIO PROFILO" ko="내 정보" tone="red" />
      <Suspense fallback={<p className="py-16 text-center text-muted">불러오는 중…</p>}>
        <MyPage />
      </Suspense>
    </Container>
  );
}
