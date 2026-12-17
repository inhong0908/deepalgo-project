'use client';

import React, { useState, useEffect } from 'react';
import {
  X, ShieldCheck, Sparkles, ArrowRight, Lock,
  CreditCard, AlertCircle, LogIn
} from 'lucide-react';
import { loadTossPayments } from '@tosspayments/tosspayments-sdk';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  user?: any;
  onSuccess?: () => void;
  onRequireAuth?: () => void;
}

const MEMBERSHIP_PRICE = 14900;
const TOSS_CLIENT_KEY =
  process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY || 'test_ck_D5GePWvyJnrK0W0k6q8gLzN97Eoq';

export default function CheckoutModal({
  isOpen,
  onClose,
  user,
  onRequireAuth,
}: CheckoutModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(true);

  const [nameError, setNameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isTestMode = TOSS_CLIENT_KEY.startsWith('test_');

  useEffect(() => {
    if (user) {
      const metaName =
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        (user.email ? user.email.split('@')[0] : '');
      setCustomerName((prev) => prev || metaName || '');
      setCustomerEmail((prev) => prev || user.email || '');
    }
  }, [user, isOpen]);

  if (!isOpen) return null;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError('');
    setEmailError('');
    setSubmitError('');

    if (!user?.id) {
      if (onRequireAuth) {
        onRequireAuth();
      } else {
        setSubmitError('결제 전 먼저 로그인해 주세요.');
      }
      return;
    }

    const trimmedName = customerName.trim();
    const trimmedEmail = customerEmail.trim();

    let hasErr = false;
    if (!trimmedName) {
      setNameError('결제자 이름을 입력해 주세요.');
      hasErr = true;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEmailError('올바른 이메일 주소를 입력해 주세요.');
      hasErr = true;
    }
    if (!agreeTerms) {
      setSubmitError('필수 안내 및 면책 사항에 동의해 주세요.');
      hasErr = true;
    }
    if (hasErr) return;

    setIsSubmitting(true);
    try {
      const tossPayments = await loadTossPayments(TOSS_CLIENT_KEY);
      const payment = tossPayments.payment({
        customerKey: user.id,
      });

      const orderId = `DEEPALGO-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

      await payment.requestPayment({
        method: 'CARD',
        amount: {
          currency: 'KRW',
          value: MEMBERSHIP_PRICE,
        },
        orderId,
        orderName: '딥알고 (DeepAlgo) 30일 멤버십',
        successUrl: `${window.location.origin}/payment/success`,
        failUrl: `${window.location.origin}/payment/fail`,
        customerEmail: trimmedEmail,
        customerName: trimmedName,
      });
    } catch (err: any) {
      if (err?.code === 'USER_CANCEL') {
        setSubmitError('결제가 취소되었습니다. 필요하실 때 다시 시도해 주세요.');
      } else {
        setSubmitError(err?.message || '토스페이먼츠 결제창을 여는 중 오류가 발생했습니다.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-md rounded-3xl border border-[#E8E2D8] bg-[#FBF9F5] text-[#1C1917] shadow-2xl overflow-hidden transition-all duration-200 max-h-[92vh] flex flex-col">
        {/* Top Accent Bar */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0064FF] via-emerald-500 to-teal-500" />

        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-[#E8E2D8] flex items-center justify-between shrink-0 bg-white/70">
          <div className="flex items-center gap-2.5">
            <img
              src="/deepalgo_logo.png"
              alt="DeepAlgo"
              className="w-7 h-7 rounded-lg object-contain"
            />
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="font-extrabold text-sm sm:text-base text-[#1C1917]">
                  딥알고 멤버십 결제
                </h3>
                {isTestMode && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#0064FF] border border-blue-200">
                    테스트 모드
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#78716C]">
                토스페이먼츠 안전 결제 · 결제 즉시 채널 초대 발급
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-[#78716C] hover:text-[#1C1917] hover:bg-[#EFE9DF] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
          {/* Price Box */}
          <div className="p-4 rounded-2xl border border-[#DFD7C7] bg-[#F5EFE6] space-y-2 text-center">
            <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
              <Sparkles className="w-3 h-3 text-emerald-600" />
              <span>베타 멤버십 30일 이용권</span>
            </div>
            <div className="flex items-baseline justify-center gap-1">
              <span className="text-3xl font-black font-mono text-emerald-600 tracking-tight">
                {MEMBERSHIP_PRICE.toLocaleString()}
              </span>
              <span className="text-xs font-bold text-[#1C1917]">원 / 30일</span>
            </div>
            <p className="text-[11px] text-[#57534E]">
              결제 승인 즉시 공식 텔레그램 1회용 입장 링크 및 실시간 포착 일지가 열립니다.
            </p>
          </div>

          {!user?.id ? (
            <div className="p-5 rounded-2xl border border-[#E8E2D8] bg-white text-center space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="font-bold text-sm text-[#1C1917]">로그인이 필요합니다</p>
                <p className="text-[11px] text-[#78716C] leading-relaxed">
                  결제 내역 저장과 본인 전용 텔레그램 1회용 입장 링크 발급을 위해 먼저 로그인해 주세요.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (onRequireAuth) onRequireAuth();
                }}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-md shadow-emerald-600/20 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Google / 이메일로 로그인하기</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handlePay} className="space-y-3.5">
              {/* Name */}
              <div>
                <label className="block font-bold text-[#44403C] mb-1">
                  결제자 이름 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (nameError) setNameError('');
                  }}
                  placeholder="이름을 입력하세요"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8E2D8] text-[#1C1917] placeholder:text-[#A8A29E] text-xs font-medium outline-none focus:border-emerald-600 transition"
                />
                {nameError && (
                  <p className="mt-1 text-[11px] text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    <span>{nameError}</span>
                  </p>
                )}
              </div>

              {/* Email */}
              <div>
                <label className="block font-bold text-[#44403C] mb-1">
                  영수증 수신 이메일 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => {
                    setCustomerEmail(e.target.value);
                    if (emailError) setEmailError('');
                  }}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8E2D8] text-[#1C1917] placeholder:text-[#A8A29E] text-xs font-medium outline-none focus:border-emerald-600 transition"
                />
                {emailError && (
                  <p className="mt-1 text-[11px] text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    <span>{emailError}</span>
                  </p>
                )}
              </div>

              {/* Terms & Links */}
              <label className="flex items-start gap-2 pt-1 text-[11px] text-[#57534E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreeTerms}
                  onChange={(e) => setAgreeTerms(e.target.checked)}
                  className="mt-0.5 rounded border-[#D6CEC0] text-emerald-600 focus:ring-0"
                />
                <span>
                  <strong className="text-[#1C1917]">[필수]</strong>{' '}
                  <a
                    href="/terms"
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="underline font-bold text-[#1C1917] hover:text-emerald-700"
                  >
                    이용약관·환불 규정
                  </a>{' '}
                  및{' '}
                  <a
                    href="/privacy"
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="underline font-bold text-[#1C1917] hover:text-emerald-700"
                  >
                    개인정보 처리방침
                  </a>
                  을 확인하였으며 투자 유의사항에 동의합니다.
                </span>
              </label>

              {/* Investor Protection Notice */}
              <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E8E2D8] text-[10px] leading-relaxed text-[#57534E] space-y-0.5">
                <p>• 개별적인 투자 상담과 자금운용이 불가능합니다.</p>
                <p>• 원금 손실이 발생할 수 있으며 그 손실은 투자자에게 귀속됩니다.</p>
                <p>• 본 서비스는 정식 금융투자업자가 아니며, 유료 서비스 정식 개시 전 관련 법령에 따른 사업자·신고 절차를 이행합니다.</p>
              </div>

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 sm:py-4 rounded-2xl bg-[#0064FF] hover:bg-[#0052D4] text-white font-black text-xs sm:text-sm transition shadow-lg shadow-blue-600/20 disabled:opacity-50 cursor-pointer active:scale-[0.98] flex items-center justify-center gap-2"
              >
                <CreditCard className="w-4 h-4 shrink-0" />
                <span>
                  {isSubmitting
                    ? '토스페이먼츠 결제창 연결 중...'
                    : `${MEMBERSHIP_PRICE.toLocaleString()}원 토스페이먼츠로 결제하기`}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <div className="flex items-center justify-center gap-1.5 text-[10px] text-[#78716C] pt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  {isTestMode
                    ? '현재 테스트 결제 모드입니다 (실제 카드 청구 및 출금이 발생하지 않습니다)'
                    : '토스페이먼츠 암호화 결제 승인 서버를 통해 안전하게 처리됩니다'}
                </span>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
