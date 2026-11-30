import React, { useId } from 'react';

interface ClipStudioLogoProps {
  size?: number;
  className?: string;
  animateColors?: boolean;
}

/**
 * Hand-crafted vector mark faithful to the folded cobalt/royal-blue rounded play emblem,
 * with subtle living color shifts across the internal gradients.
 */
export const ClipStudioLogo: React.FC<ClipStudioLogoProps> = ({
  size = 56,
  className = '',
  animateColors = true,
}) => {
  const uid = useId().replace(/:/g, '');
  const baseGradId = `cs-base-${uid}`;
  const shadowGradId = `cs-cavity-${uid}`;
  const ribbonGradId = `cs-ribbon-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`select-none ${animateColors ? 'studio-logo-chroma' : ''} ${className}`}
    >
      <defs>
        {/* Main deep royal-to-navy upper/left body */}
        <linearGradient
          id={baseGradId}
          x1="14"
          y1="14"
          x2="78"
          y2="78"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#001B6B">
            {animateColors && (
              <animate
                attributeName="stop-color"
                values="#001B6B;#002B99;#001452;#001B6B"
                dur="5.4s"
                repeatCount="indefinite"
              />
            )}
          </stop>
          <stop offset="52%" stopColor="#003BB8">
            {animateColors && (
              <animate
                attributeName="stop-color"
                values="#003BB8;#0458EB;#002E99;#003BB8"
                dur="5.4s"
                repeatCount="indefinite"
              />
            )}
          </stop>
          <stop offset="100%" stopColor="#0455EB">
            {animateColors && (
              <animate
                attributeName="stop-color"
                values="#0455EB;#1270FF;#0041C2;#0455EB"
                dur="5.4s"
                repeatCount="indefinite"
              />
            )}
          </stop>
        </linearGradient>

        {/* Deep recessed navy fold cavity on the right */}
        <linearGradient
          id={shadowGradId}
          x1="50"
          y1="38"
          x2="82"
          y2="68"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#000B2E">
            {animateColors && (
              <animate
                attributeName="stop-color"
                values="#000B2E;#00154D;#000824;#000B2E"
                dur="6.2s"
                repeatCount="indefinite"
              />
            )}
          </stop>
          <stop offset="100%" stopColor="#00237A">
            {animateColors && (
              <animate
                attributeName="stop-color"
                values="#00237A;#0036A6;#001B5E;#00237A"
                dur="6.2s"
                repeatCount="indefinite"
              />
            )}
          </stop>
        </linearGradient>

        {/* Bright foreground curled lower-left flap */}
        <linearGradient
          id={ribbonGradId}
          x1="20"
          y1="86"
          x2="66"
          y2="34"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#0052E6">
            {animateColors && (
              <animate
                attributeName="stop-color"
                values="#0052E6;#0B75FF;#0042BD;#0052E6"
                dur="4.8s"
                repeatCount="indefinite"
              />
            )}
          </stop>
          <stop offset="55%" stopColor="#0066FF">
            {animateColors && (
              <animate
                attributeName="stop-color"
                values="#0066FF;#2185FF;#0056EB;#0066FF"
                dur="4.8s"
                repeatCount="indefinite"
              />
            )}
          </stop>
          <stop offset="100%" stopColor="#003ECC">
            {animateColors && (
              <animate
                attributeName="stop-color"
                values="#003ECC;#055EF0;#0031A8;#003ECC"
                dur="4.8s"
                repeatCount="indefinite"
              />
            )}
          </stop>
        </linearGradient>
      </defs>

      {/* Outer rounded play-triangle silhouette */}
      <path
        d="M 18 26 C 18 15 29 10 38 15 L 77 37 C 87 43 87 57 77 63 L 38 85 C 29 90 18 85 18 74 Z"
        fill={`url(#${baseGradId})`}
      />

      {/* Recessed curled navy fold on right side */}
      <path
        d="M 77 37 C 66 31 56 37 51 45 C 46 53 45 72 34 86 L 38 85 L 77 63 C 87 57 87 43 77 37 Z"
        fill={`url(#${shadowGradId})`}
      />

      {/* Foreground curled bright-blue ribbon sweeping up from bottom-left */}
      <path
        d="M 19 73 C 19 84 29 89 39 84 C 48 79 50 61 55 46 C 58 37 66 34 73 36 C 64 33 56 36 47 44 L 22 66 C 20 68 19 70 19 73 Z"
        fill={`url(#${ribbonGradId})`}
      />
    </svg>
  );
};
