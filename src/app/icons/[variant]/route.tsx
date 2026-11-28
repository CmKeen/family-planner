import { ImageResponse } from 'next/og';

const SIZES: Record<string, { size: number; padding: number }> = {
  '192': { size: 192, padding: 0 },
  '512': { size: 512, padding: 0 },
  maskable: { size: 512, padding: 0.12 },
};

/** App icon: a cream plate on terracotta, drawn on the fly. */
export async function GET(_req: Request, { params }: { params: Promise<{ variant: string }> }) {
  const { variant } = await params;
  const spec = SIZES[variant] ?? SIZES['512'];
  const s = spec.size;
  const plate = s * (0.62 - spec.padding);
  return new ImageResponse(
    (
      <div style={{ width: s, height: s, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#B5562F' }}>
        <div
          style={{
            width: plate,
            height: plate,
            borderRadius: plate,
            background: '#F6EFE4',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: `0 ${s * 0.02}px ${s * 0.06}px rgba(0,0,0,.25)`,
          }}
        >
          <div
            style={{
              width: plate * 0.62,
              height: plate * 0.62,
              borderRadius: plate,
              border: `${Math.max(2, s * 0.012)}px solid #EBDDC9`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#B5562F',
              fontSize: plate * 0.34,
              fontWeight: 700,
              fontFamily: 'serif',
            }}
          >
            M
          </div>
        </div>
      </div>
    ),
    { width: s, height: s },
  );
}
