import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/lib/site";
import { Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "이용약관" };

export default function TermsPage() {
  const h2 = "mt-8 mb-2 text-lg font-bold";
  return (
    <Container className="pb-[72px] pt-10">
      <SectionLabel title="REGOLE" ko="이용약관" tone="red" sub={`시행일 ${SITE.termsVersion}`} />
      <article className="mt-6 max-w-[760px] text-[15px] leading-relaxed text-ink-2">
        <h2 className={h2}>1. 사이트</h2>
        <p>{SITE.name}는 AC밀란 팬이 만든 비영리 개인 프로젝트로, AC밀란 구단과 관계가 없어요. 경기·선수 정보는 공개 자료를 자동으로 모은 것이라 늦거나 틀릴 수 있어요.</p>

        <h2 className={h2}>2. 가입</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>구글·카카오 계정으로 가입하며, 만 14세 이상만 가입할 수 있어요.</li>
          <li>닉네임에 다른 사람·구단·선수를 사칭하거나 욕설을 쓰면 운영자가 바꾸거나 이용을 제한할 수 있어요.</li>
        </ul>

        <h2 className={h2}>3. 게시물</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>댓글의 책임은 쓴 사람에게 있어요. 욕설·비하·혐오, 개인정보 노출, 도배·광고, 불법 내용, 다른 사람의 저작물 무단 게시는 금지예요.</li>
          <li>신고가 쌓이거나 운영자가 판단하면 댓글을 숨기고, 반복되면 일정 기간 이용을 정지할 수 있어요.</li>
          <li>권리 침해를 이유로 삭제를 요청하면 확인하는 동안 해당 글을 임시로 숨길 수 있어요.</li>
          <li>탈퇴해도 쓴 댓글은 남고 작성자는 &ldquo;탈퇴한 사용자&rdquo;로 표시돼요 (<Link href="/privacy" className="underline">개인정보처리방침</Link> 3번).</li>
          <li>댓글은 15초에 1개, 한 시간에 30개까지 쓸 수 있어요.</li>
        </ul>

        <h2 className={h2}>4. 팬 평점·승부 예측·랭킹</h2>
        <p>팬 평점과 예측은 재미를 위한 기능이며 상품이나 금전 보상이 없어요. 배당 정보는 참고용이고 베팅을 권하지 않아요.</p>

        <h2 className={h2}>5. 서비스 변경·중단</h2>
        <p>개인 프로젝트라 기능을 바꾸거나 중단할 수 있어요. 중요한 변경은 사이트에 알릴게요.</p>
      </article>
    </Container>
  );
}
