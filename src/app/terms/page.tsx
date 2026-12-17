import Link from 'next/link';
import { ArrowLeft, ShieldAlert } from 'lucide-react';

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-xl border border-[#E8E2D8] bg-white hover:bg-[#F5EFE6] transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>메인으로 돌아가기</span>
        </Link>

        <div className="rounded-3xl border border-[#E8E2D8] bg-white p-6 sm:p-10 shadow-xs space-y-6 text-xs sm:text-sm leading-relaxed text-[#44403C]">
          <div className="border-b border-[#E8E2D8] pb-5 space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
              <span>이용약관 및 환불·면책 규정</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-[#1C1917]">서비스 이용약관</h1>
            <p className="text-xs text-[#78716C]">시행일자: 2026년 11월 27일</p>
          </div>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1C1917]">제1조 (서비스의 성격 및 범위)</h2>
            <p>
              DeepAlgo(딥알고)는 미국 S&P 500 상장 종목의 공개 시장 데이터를 기반으로 정해진 규칙에 따라 산출된 참고용 시그널 데이터와 개인 포트폴리오 계산 도구를 제공하는 소프트웨어 정보 서비스입니다.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1C1917]">제2조 (투자자 보호 및 법적 고지)</h2>
            <ul className="list-disc pl-5 space-y-1 font-medium text-[#1C1917]">
              <li>개별적인 투자 상담과 자금운용이 불가능합니다.</li>
              <li>원금 손실이 발생할 수 있으며 그 손실은 투자자에게 귀속됩니다.</li>
              <li>본 서비스는 정식 금융투자업자가 제공하는 투자자문이 아니며, 유료 서비스 정식 개시 전 관련 법령에 따른 사업자 및 신고 절차를 준수합니다.</li>
              <li>모든 텔레그램 시그널 알림은 양방향 채팅 리딩이 아닌 단방향 정보 전달 형태로만 운영됩니다.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1C1917]">제3조 (유료 멤버십 및 환불 규정)</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>유료 멤버십은 결제 승인 시점으로부터 30일간 활성화되며, 디지털 콘텐츠(실시간 시그널 열람 권한 및 1회용 텔레그램 채널 초대 링크)가 즉시 제공됩니다.</li>
              <li>결제일로부터 7일 이내에 유료 시그널 열람 및 텔레그램 채널 입장을 전혀 이용하지 않은 경우에 한해 전액 환불(청약철회)을 요청할 수 있습니다.</li>
              <li>이미 1회용 텔레그램 초대 링크를 사용하여 채널에 입장했거나 실시간 유료 시그널 콘텐츠를 열람한 이후에는 디지털 콘텐츠의 특성상 전자상거래법 제17조 제2항에 따라 청약철회가 제한될 수 있으며, 중도 해지 시 이용 일수 및 결제 수수료를 공제한 잔여 일할 기준은 개별 안내를 따릅니다.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1C1917]">제4조 (면책 및 과거 성과 안내)</h2>
            <p>
              서비스에 표시되는 과거 시뮬레이션 및 과거 청산 기록은 참고용 정보이며, 미래 수익을 보장하지 않습니다. 시뮬레이션 결과에는 거래 수수료, 세금, 슬리피지 등이 반영되지 않을 수 있습니다.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1C1917]">제5조 (문의 및 환불 접수)</h2>
            <p>
              서비스 이용 및 결제·환불 관련 문의는 공식 이메일(<a href="mailto:deepalgo.official@gmail.com" className="underline font-semibold text-emerald-700">deepalgo.official@gmail.com</a>)로 접수해 주세요.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
