import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export default function PrivacyPolicyPage() {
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
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>개인정보 보호</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-[#1C1917]">개인정보 처리방침</h1>
            <p className="text-xs text-[#78716C]">시행일자: 2026년 11월 27일</p>
          </div>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1C1917]">1. 수집하는 개인정보 항목 및 수집 방법</h2>
            <p>
              DeepAlgo(딥알고, 이하 "서비스")는 회원가입, 멤버십 결제 처리 및 자산 포털 제공을 위해 아래와 같은 최소한의 개인정보를 수집합니다.
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>회원가입/로그인(Google OAuth·이메일): 이메일 주소, 이름(프로필 닉네임), 고유 식별자(UID)</li>
              <li>유료 멤버십 결제(토스페이먼츠): 결제자명, 영수증 수신 이메일, 주문번호, 결제 승인 키</li>
              <li>서비스 이용 기록: 사용자가 직접 입력한 포트폴리오 종목·수량·단가, 접속 로그</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1C1917]">2. 개인정보의 이용 목적</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>회원 본인 확인, 구독 등급(free/paid) 및 이용 기간 관리</li>
              <li>결제 승인 처리, 1회용 텔레그램 채널 초대 링크 발급 및 고객 문의 대응</li>
              <li>개인 포트폴리오 저장 및 실시간 시세 기반 평가손익 조회 기능 제공</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1C1917]">3. 보유 및 이용 기간</h2>
            <p>
              회원 탈퇴 시 지체 없이 파기하는 것을 원칙으로 합니다. 단, 전자상거래 등에서의 소비자보호에 관한 법률 등 관계 법령에 따라 보존이 필요한 경우 아래 기간 동안 안전하게 보관 후 파기합니다.
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>계약 또는 청약철회, 대금결제 및 재화 등의 공급에 관한 기록: 5년</li>
              <li>소비자의 불만 또는 분쟁처리에 관한 기록: 3년</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1C1917]">4. 개인정보 처리 위탁 및 제3자 제공</h2>
            <p>
              서비스는 회원의 동의 없이 개인정보를 외부에 판매하거나 무단 제공하지 않으며, 안정적 서비스 운영을 위해 아래 인프라에 처리를 위탁합니다.
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>인증 및 데이터베이스 저장: Supabase</li>
              <li>웹 애플리케이션 호스팅: Vercel</li>
              <li>결제 승인 및 정산 처리: 토스페이먼츠(주)</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1C1917]">5. 이용자의 권리 및 문의</h2>
            <p>
              이용자는 언제든지 본인 계정의 개인정보 열람·수정·삭제 및 회원 탈퇴를 요청할 수 있으며, 관련 문의는 서비스 공식 이메일(<a href="mailto:deepalgo.official@gmail.com" className="underline font-semibold text-emerald-700">deepalgo.official@gmail.com</a>)로 접수하실 수 있습니다.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
