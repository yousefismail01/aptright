import type { Metadata } from 'next';
import { SavedView } from './SavedView';

export const metadata: Metadata = {
  title: 'Your saved buildings | AptRight',
  description: 'The apartments you are considering, kept in your browser.',
};

export default function SavedPage() {
  return <SavedView />;
}
