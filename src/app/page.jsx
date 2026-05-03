'use client';
import dynamic from 'next/dynamic';

// Dynamic import to avoid SSR issues with the client-heavy app
const HTNApp = dynamic(() => import('../components/HTNApp'), { ssr: false });

export default function Home() {
  return <HTNApp />;
}
