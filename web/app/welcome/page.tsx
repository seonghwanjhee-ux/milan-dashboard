import type { Metadata } from "next";
import { Suspense } from "react";
import { WelcomeForm } from "@/components/auth/pages";
import { Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "가입", robots: { index: false } };

export default function Page() {
  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <SectionLabel title="BENVENUTO" ko="가입 마치기" tone="red" />
      <Suspense fallback={<p className="py-16 text-center text-muted">불러오는 중…</p>}>
        <WelcomeForm />
      </Suspense>
    </Container>
  );
}
