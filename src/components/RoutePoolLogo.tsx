import Image from 'next/image';

export function RoutePoolLogo({
  showWordmark = true,
  size = 'md',
}: {
  showWordmark?: boolean;
  wordmarkStyle?: 'spaced' | 'standard';
  size?: 'sm' | 'md';
}) {
  if (!showWordmark) {
    const dim = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
    return (
      <span
        className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0D1117] p-1 select-none`}
      >
        <Image
          src="/routepool-mark.png"
          alt="RoutePool"
          width={360}
          height={360}
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  return (
    <span className="inline-flex shrink-0 items-center select-none">
      <Image
        src="/routepool-logo.png"
        alt="RoutePool"
        width={1330}
        height={322}
        priority
        className={size === 'sm' ? 'h-7 w-auto' : 'h-8 w-auto'}
      />
    </span>
  );
}
