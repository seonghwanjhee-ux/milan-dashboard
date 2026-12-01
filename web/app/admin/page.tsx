import type { Metadata } from "next";
import { AdminPanel } from "@/components/community/pages";
import { Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "관리", robots: { index: false } };

export default function AdminPage() {
  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <SectionLabel title="ADMIN" ko="신고 관리" tone="red" />
      <AdminPanel />
    </Container>
  );
}
