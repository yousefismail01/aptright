import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CompareView } from './CompareView';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Compare buildings | AptRight',
  description: 'Put up to four New York City buildings side by side and see how they differ.',
};

export default function ComparePage() {
  return (
    <Suspense fallback={<div className="page py-16" />}>
      <CompareView />
    </Suspense>
  );
}
