import { redirect } from 'next/navigation';

export default async function DashboardRedirectPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolved = await searchParams;
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(resolved || {})) {
    if (typeof val === 'string') {
      qs.set(key, val);
    } else if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string') qs.append(key, item);
      }
    }
  }
  const query = qs.toString();
  redirect(`/clipes${query ? `?${query}` : ''}`);
}
