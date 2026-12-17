'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import AuthModal from '@/components/AuthModal';
import { createClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    async function checkUser() {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        router.replace('/dashboard');
      } else {
        setChecking(false);
      }
    }
    checkUser();
  }, [router]);

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FBF9F5]">
        <div className="w-8 h-8 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen relative flex flex-col justify-between bg-[#FBF9F5] text-[#1C1917]">
      {/* Top Header */}
      <header className="p-4 sm:p-6 flex items-center justify-between max-w-5xl mx-auto w-full">
        <Link 
          href="/"
          className="inline-flex items-center gap-2 text-xs font-bold px-3.5 py-2 rounded-xl border border-[#E8E2D8] bg-white text-[#1C1917] hover:bg-[#F5EFE6] transition shadow-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>메인으로 돌아가기</span>
        </Link>
      </header>

      {/* Centered Auth Modal displayed always open */}
      <main className="flex-1 flex items-center justify-center p-4">
        <AuthModal
          isOpen={true}
          onClose={() => router.push('/')}
          defaultMode="login"
          onSuccess={() => router.push('/dashboard')}
        />
      </main>

      {/* Footer */}
      <footer className="p-6 text-center text-xs text-[#78716C]">
        © 2026 DeepAlgo. All rights reserved.
      </footer>
    </div>
  );
}
