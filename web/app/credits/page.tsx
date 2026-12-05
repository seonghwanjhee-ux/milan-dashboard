import type { Metadata } from "next";
import Link from "next/link";
import { getCredits } from "@/lib/data";
import { Card, Container, Empty, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "사진 출처" };

export default async function CreditsPage() {
  const credits = await getCredits();
  return (
    <Container className="flex flex-col gap-6 pb-[72px] pt-10">
      <h1 className="sr-only">사진 출처</h1>
      <div className="flex flex-col gap-2.5">
        <SectionLabel title="CREDITI" ko="출처" sub="사이트에 쓰인 사진의 작가·라이선스·원본" />
        <p className="max-w-3xl text-[15px] leading-relaxed text-muted">
          선수·배경 사진은 Wikimedia Commons에서 자유 라이선스(CC0, CC BY, CC BY-SA, 퍼블릭 도메인)인 것만 골라 썼어요.
          사진 파일은 편집하지 않고 화면에서 잘라 보여줘요. 각 사진의 저작권은 아래 작가에게 있어요.
          구단 엠블럼은 경기·순위표에서 팀을 구분하는 작은 아이콘으로만 쓰고, 상표권은 각 구단에 있어요.
        </p>
      </div>
      <Card>
        {credits.length === 0 ? <Empty title="아직 쓰인 사진이 없어요" /> : (
          <div className="-mx-4 overflow-x-auto sm:mx-0">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-muted">
                <th className="px-3 py-2 font-medium">구분</th><th className="px-3 py-2 font-medium">대상</th>
                <th className="px-3 py-2 font-medium">작가</th><th className="px-3 py-2 font-medium">라이선스</th>
                <th className="px-3 py-2 font-medium">원본</th>
              </tr></thead>
              <tbody>
                {credits.map((c) => (
                  <tr key={`${c.kind}-${c.subject}`} className="border-b border-line last:border-0">
                    <td className="px-3 py-2 text-muted">{c.kind}</td>
                    <td className="px-3 py-2 font-medium">{c.href ? <Link href={c.href} className="hover:text-red-ink">{c.subject}</Link> : c.subject}</td>
                    <td className="px-3 py-2">{c.author ?? (c.original_url ? "작가 미상" : "—")}</td>
                    <td className="px-3 py-2">{c.license_url ? <a href={c.license_url} target="_blank" rel="noreferrer" className="hover:underline">{c.license}</a> : c.license || "—"}</td>
                    <td className="max-w-[260px] truncate px-3 py-2">{c.original_url
                      ? <a href={c.original_url} target="_blank" rel="noreferrer" className="text-red-ink hover:underline" title={c.file_title}>{c.file_title}</a>
                      : <span className="text-muted">직접 추가</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Container>
  );
}
