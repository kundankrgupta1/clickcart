import { VerticalLanding } from '@/components/storefront/LandingPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Home & Décor' };

export default function Page({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  return <VerticalLanding vertical="home-decor" searchParams={searchParams} />;
}
