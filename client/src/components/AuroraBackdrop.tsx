import { cn } from '@/lib/utils';

interface AuroraBackdropProps {
  className?: string;
  intensity?: 'hero' | 'subtle' | 'ambient';
}

export default function AuroraBackdrop({ className, intensity = 'hero' }: AuroraBackdropProps) {
  const opacityClass =
    intensity === 'hero'
      ? 'opacity-30 dark:opacity-100'
      : intensity === 'subtle'
        ? 'opacity-20 dark:opacity-55'
        : 'opacity-0 dark:opacity-30';

  return (
    <div
      aria-hidden="true"
      className={cn(
        'aurora-ember select-none transition-opacity duration-500 print:hidden',
        opacityClass,
        className
      )}
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full scale-110"
        style={{ filter: 'blur(52px)' }}
      >
        <defs>
          <linearGradient id="pw-aurora-wave" x1="0%" y1="12%" x2="100%" y2="78%">
            <stop offset="0%" stopColor="#04198c" stopOpacity="0.95" />
            <stop offset="28%" stopColor="#0c34e6" stopOpacity="0.96" />
            <stop offset="52%" stopColor="#162eb8" stopOpacity="0.88" />
            <stop offset="68%" stopColor="#5e3170" stopOpacity="0.72" />
            <stop offset="86%" stopColor="#d95f06" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#f57c0a" stopOpacity="0.85" />
          </linearGradient>
          <radialGradient id="pw-cobalt-glow" cx="24%" cy="34%" r="36%">
            <stop offset="0%" stopColor="#0a38ff" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#0622a8" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="pw-ember-glow" cx="83%" cy="62%" r="28%">
            <stop offset="0%" stopColor="#ff7b0f" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#c94f02" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
        </defs>

        <ellipse cx="320" cy="300" rx="440" ry="200" fill="url(#pw-cobalt-glow)" />
        <ellipse cx="1180" cy="560" rx="340" ry="185" fill="url(#pw-ember-glow)" />
        <path
          d="M 40 215 C 240 210, 360 355, 560 380 C 760 405, 860 545, 1080 565 C 1220 578, 1300 545, 1380 535"
          fill="none"
          stroke="url(#pw-aurora-wave)"
          strokeWidth="195"
          strokeLinecap="round"
        />
      </svg>

      {/* Subtle analog film grain matching the luminous falloff of the dark aurora */}
      <div className="ember-grain pointer-events-none absolute inset-0 opacity-[0.06] mix-blend-overlay" />
    </div>
  );
}
