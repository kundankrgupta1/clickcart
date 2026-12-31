import { VerticalLanding } from '@/components/storefront/LandingPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Electronics' };

export default function Page({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  return <VerticalLanding vertical="electronics" searchParams={searchParams} />;
}
