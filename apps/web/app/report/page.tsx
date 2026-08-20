import { Suspense } from 'react';
import { ReportView } from './ReportView';

export const dynamic = 'force-dynamic';

export default function ReportPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-3xl px-5 py-16" />}>
      <ReportView />
    </Suspense>
  );
}
