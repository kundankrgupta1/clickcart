import { CampaignLanding } from '@/components/storefront/LandingPage';

export const dynamic = 'force-dynamic';

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const [{ slug }, { preview }] = await Promise.all([params, searchParams]);
  return <CampaignLanding slug={slug} preview={preview} />;
}
