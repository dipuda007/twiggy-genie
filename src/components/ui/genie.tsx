const SIZES = { hello: [352, 506], stop: [374, 378], bill: [356, 378], ride: [352, 378] } as const;

/** The genie in one of four poses. The text next to it says what matters, so screen readers skip the picture. */
export function Genie({ pose, className = "" }: { pose: keyof typeof SIZES; className?: string }) {
  const [width, height] = SIZES[pose];
  return <img src={`/art/genie-${pose}.svg`} alt="" width={width} height={height} className={className} />;
}
