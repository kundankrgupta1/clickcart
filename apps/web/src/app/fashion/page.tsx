import { VerticalLanding } from '@/components/storefront/LandingPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Fashion & Clothing' };

export default function Page({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  return <VerticalLanding vertical="fashion" searchParams={searchParams} />;
}
