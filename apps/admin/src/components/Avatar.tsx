import { cn } from "@/components/ui/button";

/** "Govind Singh" → "GS", "kundan" → "K". */
export function initials(name: string | null | undefined) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/** Round initials badge for the signed-in person. */
export function Avatar({ name, size = 'sm', className }: { name: string; size?: 'sm' | 'lg'; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700',
        size === 'sm' ? 'h-9 w-9 text-xs' : 'h-16 w-16 text-xl',
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
