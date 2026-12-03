'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/lib/auth';

export default function ProfileRedirect() {
  const { me } = useAuth();
  const router = useRouter();
  useEffect(() => {
    router.replace(me?.employeeId ? `/personel/${me.employeeId}` : '/guvenlik');
  }, [me, router]);
  return null;
}
