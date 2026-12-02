import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import { Container, SectionLabel } from "@/components/ui";

export const metadata: Metadata = { title: "개인정보처리방침" };

const hasContact = !SITE.contactEmail.startsWith("[");

/** 개인정보처리방침. 내용을 바꾸면 lib/site.ts의 termsVersion과 시행일을 함께 올린다 */
export default function PrivacyPage() {
  const h2 = "mt-8 mb-2 text-lg font-bold";
  return (
    <Container className="pb-[72px] pt-10">
      <SectionLabel title="PRIVACY" ko="개인정보처리방침" tone="red" sub={`시행일 ${SITE.termsVersion}`} />
      <article className="mt-6 max-w-[760px] text-[15px] leading-relaxed text-ink-2">
        <p>{SITE.name}(이하 &ldquo;사이트&rdquo;)은 AC밀란 팬이 만든 비영리 개인 프로젝트예요. 회원 기능(댓글·팬 평점·예측 랭킹·내 포메이션)에 꼭 필요한 정보만 받고, 광고나 마케팅에 쓰지 않아요.</p>

        <h2 className={h2}>1. 받는 정보</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>소셜 로그인 고유 번호</b>(구글·카카오가 주는 계정 식별값)와 <b>닉네임</b>(가입 때 직접 정함)</li>
          <li>가입 시각, 만 14세 이상 확인 시각, 동의한 약관 버전, 로그인 방식(구글/카카오)</li>
          <li>사이트에 쓴 댓글·공감·신고, 팬 평점, 승부 예측, 저장한 포메이션</li>
          <li>
            <b>구글로 로그인한 경우의 이메일</b>: 구글은 로그인할 때 이메일을 함께 보내서 인증 시스템(Supabase Auth)에 저장돼요.
            사이트는 이 이메일을 다른 표로 옮기거나, 화면에 보여주거나, 연락·마케팅에 쓰지 않아요. 카카오는 닉네임만 받고 이메일은 받지 않아요.
          </li>
          <li>접속 기록: 서비스 운영 업체(아래 4번)가 보안을 위해 남기는 IP 주소·접속 시각. 도배 방지를 위해 투표 때 IP는 되돌릴 수 없는 해시로만 잠시 저장해요.</li>
        </ul>
        <p className="mt-2 text-sm text-muted">로그인하지 않고 쓰는 기능(기사 반응, MOTM·선발 투표, 비로그인 승부 예측)은 브라우저가 만든 무작위 기기 번호를 해시로만 저장하며 누구인지 알 수 없어요.</p>

        <h2 className={h2}>2. 쓰는 목적</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>회원 확인과 로그인 유지</li>
          <li>댓글·평점·예측 랭킹·내 포메이션 기능 제공 (랭킹에는 닉네임만 보여요)</li>
          <li>도배·욕설 등 부정 이용 방지와 신고 처리</li>
        </ul>

        <h2 className={h2}>3. 보관 기간과 탈퇴</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>회원 정보는 <b>탈퇴하면 바로 지워요</b> (내 정보 → 탈퇴).</li>
          <li><b>쓴 댓글은 탈퇴 후에도 남고</b>, 작성자 표시가 &ldquo;탈퇴한 사용자&rdquo;로 바뀌어 누구인지 알 수 없게 돼요. 지우고 싶은 댓글은 탈퇴 전에 직접 삭제해 주세요.</li>
          <li>공감·신고 기록, 저장한 포메이션은 탈퇴와 함께 지워요. 팬 평점·승부 예측은 누구 것인지 알 수 없게 연결을 끊고 통계(평균·적중률)에만 남겨요.</li>
          <li>신고 처리에 필요한 기록은 처리 후 6개월 안에 지워요.</li>
        </ul>

        <h2 className={h2}>4. 처리를 맡기는 곳과 국외 이전</h2>
        <div className="overflow-x-auto">
          <table className="mt-1 w-full min-w-[520px] text-sm">
            <thead><tr className="border-b border-line text-left text-muted"><th className="py-2 pr-3">업체</th><th className="py-2 pr-3">맡기는 일</th><th className="py-2">위치</th></tr></thead>
            <tbody>
              <tr className="border-b border-line"><td className="py-2 pr-3">Supabase Inc.</td><td className="py-2 pr-3">데이터베이스·로그인(인증) 운영</td><td className="py-2">서버: 대한민국 서울 (AWS ap-northeast-2)</td></tr>
              <tr><td className="py-2 pr-3">Vercel Inc.</td><td className="py-2 pr-3">웹사이트 호스팅·전송 (요청이 거쳐 감)</td><td className="py-2">미국 등 (국외 이전: 위 1번 정보가 사이트 이용 중 네트워크로 전송됨)</td></tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-sm text-muted">로그인 자체는 구글·카카오가 처리해요. 사이트는 이 밖의 제3자에게 개인정보를 제공하거나 판매하지 않아요.</p>

        <h2 className={h2}>5. 만 14세 미만</h2>
        <p>만 14세 미만은 가입할 수 없어요. 가입 때 만 14세 이상임을 확인받으며, 미만인 것이 확인되면 계정을 지워요.</p>

        <h2 className={h2}>6. 이용자의 권리</h2>
        <p>언제든 내 정보를 보고(내 정보 페이지), 닉네임을 바꾸고, 댓글을 지우고, 탈퇴할 수 있어요. 그 밖의 열람·정정·삭제 요청은 아래 연락처로 보내 주세요.</p>

        <h2 className={h2}>7. 브라우저 저장소</h2>
        <p>로그인 상태 유지, 즐겨찾기 선수, 화면 설정(기록 범위·홈 구성), 기기 번호를 브라우저 저장소(localStorage)에 저장해요. 광고·추적 쿠키는 쓰지 않아요.</p>

        <h2 className={h2}>8. 문의</h2>
        <p>개인정보 담당: 사이트 운영자 · 이메일 {hasContact ? <a href={`mailto:${SITE.contactEmail}`} className="underline">{SITE.contactEmail}</a> : <span className="text-muted">(준비 중)</span>}</p>

        <p className="mt-8 text-sm text-muted">이 방침을 바꾸면 사이트에 알리고 시행일을 고쳐요.</p>
      </article>
    </Container>
  );
}
