'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { 
  X, Mail, Lock, User, Eye, EyeOff, Sparkles, 
  ArrowRight, CheckCircle2, AlertCircle, ShieldCheck 
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMode?: 'signup' | 'login';
  onSuccess?: () => void;
}

export default function AuthModal({
  isOpen,
  onClose,
  defaultMode = 'signup',
  onSuccess
}: AuthModalProps) {
  const router = useRouter();
  const [mode, setMode] = useState<'signup' | 'login'>(defaultMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [useMagicLink, setUseMagicLink] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const supabase = createClient();

  const handleGoogleLogin = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined,
        },
      });
      if (error) throw error;
    } catch (err: any) {
      setErrorMsg(err.message || '구글 로그인 중 오류가 발생했습니다.');
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      // 1. Magic Link 모드
      if (useMagicLink) {
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: {
            emailRedirectTo: typeof window !== 'undefined' ? `${window.location.origin}/dashboard` : undefined,
          },
        });
        if (error) throw error;
        setSuccessMsg('입력하신 이메일로 로그인 매직링크를 발송했습니다! 메일함을 확인해주세요.');
        setLoading(false);
        return;
      }

      // 2. 회원가입
      if (mode === 'signup') {
        if (!agreeTerms) {
          setErrorMsg('이용약관 및 개인정보 처리방침에 동의해주세요.');
          setLoading(false);
          return;
        }

        if (password.length < 6) {
          setErrorMsg('비밀번호는 최소 6자리 이상이어야 합니다.');
          setLoading(false);
          return;
        }

        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: name.trim() || email.split('@')[0],
            },
            emailRedirectTo: typeof window !== 'undefined' ? `${window.location.origin}/dashboard` : undefined,
          },
        });

        if (error) throw error;

        if (data.session) {
          setSuccessMsg('회원가입 완료! 대시보드로 이동합니다.');
          setTimeout(() => {
            onClose();
            if (onSuccess) onSuccess();
            router.push('/dashboard');
          }, 1200);
        } else {
          setSuccessMsg('가입 확인 이메일을 발송했습니다! 이메일 링크를 클릭해 인증을 완료해주세요.');
          setTimeout(() => {
            setMode('login');
            setSuccessMsg(null);
          }, 2500);
        }
      } 
      // 3. 일반 로그인
      else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          if (error.message.includes('Invalid login credentials')) {
            throw new Error('이메일 또는 비밀번호가 일치하지 않습니다.');
          }
          throw error;
        }

        setSuccessMsg('로그인 성공! 대시보드로 연결합니다.');
        setTimeout(() => {
          onClose();
          if (onSuccess) onSuccess();
          router.push('/dashboard');
        }, 1000);
      }
    } catch (err: any) {
      setErrorMsg(err.message || '인증 처리 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-md rounded-3xl border border-[#E8E2D8] bg-[#FBF9F5] text-[#1C1917] shadow-2xl overflow-hidden transition-all duration-200"
      >
        {/* Top Glow Accent */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-1 bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-400" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full text-[#78716C] hover:text-[#1C1917] hover:bg-[#EFE9DF] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="text-center space-y-1.5 pt-2">
            <img 
              src="/deepalgo_logo.png" 
              alt="DeepAlgo Logo" 
              className="w-10 h-10 rounded-xl mx-auto mb-2 object-contain shadow-md shadow-emerald-500/20"
            />
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 mb-1">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              <span>딥알고 공식 멤버십</span>
            </div>
            <h3 className="text-2xl font-black tracking-tight text-[#1C1917]">
              {mode === 'signup' ? '무료 회원가입' : '딥알고 로그인'}
            </h3>
            <p className="text-xs text-[#78716C]">
              {mode === 'signup'
                ? '가입 즉시 공식 시그널과 나만의 자산 계산기를 이용하세요.'
                : '등록하신 계정으로 자산 포트폴리오를 관리하세요.'}
            </p>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="p-1 rounded-xl border border-[#DFD7C7] bg-[#F5EFE6] flex">
            <button
              type="button"
              onClick={() => { setMode('signup'); setErrorMsg(null); setSuccessMsg(null); }}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
                mode === 'signup'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              간편 회원가입
            </button>
            <button
              type="button"
              onClick={() => { setMode('login'); setErrorMsg(null); setSuccessMsg(null); }}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
                mode === 'login'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              로그인
            </button>
          </div>

          {/* 1. Google 1-Click Button */}
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full py-3 px-4 rounded-xl border border-[#E8E2D8] bg-white hover:bg-[#F5EFE6] text-[#1C1917] font-bold text-xs flex items-center justify-center gap-2.5 transition cursor-pointer shadow-xs"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>Google 계정으로 1초 시작</span>
          </button>

          {/* Divider */}
          <div className="relative flex items-center justify-center">
            <div className="w-full border-t border-[#E8E2D8]" />
            <span className="absolute px-3 text-[11px] font-medium uppercase tracking-wider bg-[#FBF9F5] text-[#78716C]">
              또는 이메일로 계속
            </span>
          </div>

          {/* Error & Success Messages */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {/* Name field (Sign Up only) */}
            {mode === 'signup' && (
              <div className="space-y-1">
                <label className="font-bold text-[#44403C]">
                  이름 또는 닉네임
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#A8A29E]" />
                  <input
                    type="text"
                    required
                    placeholder="홍길동"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#E8E2D8] bg-white text-[#1C1917] placeholder:text-[#A8A29E] font-medium focus:outline-none focus:border-emerald-600 transition"
                  />
                </div>
              </div>
            )}

            {/* Email field */}
            <div className="space-y-1">
              <label className="font-bold text-[#44403C]">
                이메일 주소
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#A8A29E]" />
                <input
                  type="email"
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#E8E2D8] bg-white text-[#1C1917] placeholder:text-[#A8A29E] font-medium focus:outline-none focus:border-emerald-600 transition"
                />
              </div>
            </div>

            {/* Password field (unless magic link mode) */}
            {!useMagicLink && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-[#44403C]">
                    비밀번호
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => setUseMagicLink(true)}
                      className="text-[11px] text-emerald-600 font-bold hover:underline"
                    >
                      비밀번호 없이 로그인?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#A8A29E]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="6자리 이상 비밀번호"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-10 py-3 rounded-xl border border-[#E8E2D8] bg-white text-[#1C1917] placeholder:text-[#A8A29E] font-medium focus:outline-none focus:border-emerald-600 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#A8A29E] hover:text-[#1C1917]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {/* Magic Link toggle return button */}
            {useMagicLink && (
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => setUseMagicLink(false)}
                  className="text-[11px] text-emerald-600 font-bold hover:underline"
                >
                  비밀번호로 로그인하기
                </button>
              </div>
            )}

            {/* Terms checkbox (Sign Up only) */}
            {mode === 'signup' && (
              <label className="flex items-start gap-2 pt-1 text-[11px] cursor-pointer text-[#57534E]">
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
                    서비스 이용약관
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
                  에 동의합니다.
                </span>
              </label>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-zinc-950 font-extrabold text-sm transition shadow-lg shadow-emerald-500/25 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer mt-2 active:scale-98"
            >
              <span>
                {loading
                  ? '처리 중...'
                  : useMagicLink
                    ? '매직링크 로그인 링크 받기'
                    : mode === 'signup'
                      ? '무료 회원가입 완료'
                      : '로그인'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Footer Toggle text */}
          <div className="text-center pt-2">
            {mode === 'signup' ? (
              <p className="text-xs text-[#78716C]">
                이미 계정이 있으신가요?{' '}
                <button
                  type="button"
                  onClick={() => { setMode('login'); setErrorMsg(null); }}
                  className="text-emerald-700 font-bold hover:underline ml-1"
                >
                  로그인하기
                </button>
              </p>
            ) : (
              <p className="text-xs text-[#78716C]">
                아직 계정이 없으신가요?{' '}
                <button
                  type="button"
                  onClick={() => { setMode('signup'); setErrorMsg(null); }}
                  className="text-emerald-700 font-bold hover:underline ml-1"
                >
                  1초 무료 회원가입
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
